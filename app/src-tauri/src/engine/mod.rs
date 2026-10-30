//! On-device inference: llama.cpp linked into the app and driven in-process.
//!
//! Phones cannot spawn llama-server (iOS forbids subprocesses), so this replaces
//! it on mobile. It deliberately mirrors what the HTTP path gives the UI: the same
//! model status vocabulary, separate reasoning/content streams, abort-to-stop,
//! and unloading after idle so the mascot sleeps. `src/lib/llmEngine.ts` is its
//! only caller.

pub mod models;
mod prompt;
mod think;
mod utf8;

use std::fs;
use std::num::NonZeroU32;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use llama_cpp_2::context::params::LlamaContextParams;
use llama_cpp_2::llama_backend::LlamaBackend;
use llama_cpp_2::llama_batch::LlamaBatch;
use llama_cpp_2::model::LlamaModel;
use llama_cpp_2::model::params::LlamaModelParams;
use llama_cpp_2::sampling::LlamaSampler;
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri::ipc::Channel;

use prompt::{ChatMessage, chatml};
use think::{Piece, ThinkSplitter};
use utf8::Utf8Stream;

/// Tokens of context per chat. Below desktop's 8192 to leave phone memory for
/// the weights; picking the real number is item 3's job.
const N_CTX: u32 = 4096;
const N_BATCH: usize = 512;
/// Mirrors run.sh's --sleep-idle-seconds, so the mascot falls asleep the same way.
const IDLE_UNLOAD: Duration = Duration::from_secs(300);

/// Same shape as `ModelInfo` in src/lib/types.ts.
#[derive(Serialize)]
pub struct ModelInfo {
    id: String,
    /// 'loaded' | 'loading' | 'unloaded', the subset of llama-server's vocabulary
    /// that applies here.
    status: &'static str,
    runnable: bool,
}

/// Same keys as `SAMPLING` in src/lib/sampling.ts.
#[derive(Deserialize)]
pub struct Sampling {
    temperature: f32,
    top_p: f32,
    top_k: i32,
    min_p: f32,
    presence_penalty: f32,
}

#[derive(Serialize, Clone)]
#[serde(tag = "kind", content = "text", rename_all = "lowercase")]
pub enum ChatEvent {
    Reasoning(String),
    Content(String),
    /// Always the last event of a successful (or stopped) chat. The JS side waits
    /// for it, because the `invoke` promise can resolve before the final channel
    /// messages are delivered.
    Done,
}

/// llama.cpp's global init may only run once per process.
fn backend() -> &'static LlamaBackend {
    static BACKEND: OnceLock<LlamaBackend> = OnceLock::new();
    BACKEND.get_or_init(|| LlamaBackend::init().expect("llama.cpp backend init failed"))
}

#[derive(Default)]
struct Status {
    loaded: Option<(String, Arc<LlamaModel>)>,
    loading: Option<String>,
    last_used: Option<Instant>,
    /// The running chat's request id and its stop flag.
    active: Option<(String, Arc<AtomicBool>)>,
    /// A stop that arrived before its chat started running.
    early_cancel: Option<String>,
}

pub struct Engine {
    models_dir: PathBuf,
    /// Held briefly; polled by list_models while a chat is running.
    status: Mutex<Status>,
    /// One chat at a time, like llama-server with a single slot.
    busy: Mutex<()>,
    /// Model downloads in progress (see models.rs).
    downloads: models::Downloads,
}

impl Engine {
    pub fn new(models_dir: PathBuf) -> Self {
        Self {
            models_dir,
            status: Mutex::default(),
            busy: Mutex::default(),
            downloads: Mutex::default(),
        }
    }

    /// list .gguf files in the models folder
    fn list(&self) -> Vec<ModelInfo> {
        let mut ids: Vec<String> = fs::read_dir(&self.models_dir)
            .into_iter()
            .flatten()
            .flatten()
            .map(|entry| entry.path())
            .filter(|p| p.extension().is_some_and(|e| e == "gguf"))
            .filter_map(|p| p.file_stem()?.to_str().map(String::from))
            // Vision projectors ship alongside the weights but cannot chat.
            .filter(|id| !id.starts_with("mmproj"))
            .collect();
        ids.sort();

        let st = self.status.lock().unwrap();
        ids.into_iter()
            .map(|id| {
                let status = if st.loaded.as_ref().is_some_and(|(l, _)| *l == id) {
                    "loaded"
                } else if st.loading.as_deref() == Some(id.as_str()) {
                    "loading"
                } else {
                    "unloaded"
                };
                ModelInfo {
                    id,
                    status,
                    runnable: true,
                }
            })
            .collect()
    }

    /// converts a model name into a file path
    fn path_for(&self, id: &str) -> Result<PathBuf, String> {
        // The id comes from the UI; never let it name a file outside models_dir.
        if id.is_empty() || id.starts_with('.') || id.contains(['/', '\\']) {
            return Err(format!("Invalid model name: {id}"));
        }
        let path = self.models_dir.join(format!("{id}.gguf"));
        if !path.is_file() {
            return Err(format!("{id} isn't downloaded on this device."));
        }
        Ok(path)
    }

    /// The requested model, loading it (and unloading any other) if needed.
    fn model(&self, id: &str) -> Result<Arc<LlamaModel>, String> {
        let path = self.path_for(id)?;
        {
            let mut st = self.status.lock().unwrap();
            if let Some((loaded, model)) = &st.loaded
                && loaded == id
            {
                return Ok(Arc::clone(model));
            }
            // Free the old weights first; a phone cannot hold two models.
            st.loaded = None;
            st.loading = Some(id.to_string());
        }

        let params = LlamaModelParams::default().with_n_gpu_layers(999);
        let result = LlamaModel::load_from_file(backend(), &path, &params);

        let mut st = self.status.lock().unwrap();
        st.loading = None;
        let model = Arc::new(result.map_err(|e| format!("Couldn't load {id}: {e}"))?);
        st.loaded = Some((id.to_string(), Arc::clone(&model)));
        Ok(model)
    }

    /// uses the 'busy' lock, records stop flag, loads model
    fn chat(
        &self,
        request_id: String,
        model_id: &str,
        messages: &[ChatMessage],
        thinking: bool,
        sampling: &Sampling,
        emit: &mut dyn FnMut(ChatEvent),
    ) -> Result<(), String> {
        let _busy = self.busy.lock().unwrap();

        let stop = Arc::new(AtomicBool::new(false));
        {
            let mut st = self.status.lock().unwrap();
            if st.early_cancel.take().as_deref() == Some(request_id.as_str()) {
                return Ok(());
            }
            st.active = Some((request_id, Arc::clone(&stop)));
        }

        let result = self.model(model_id).and_then(|model| {
            generate(
                &model,
                &chatml(messages, thinking),
                thinking,
                sampling,
                &stop,
                emit,
            )
        });

        let mut st = self.status.lock().unwrap();
        st.active = None;
        st.last_used = Some(Instant::now());
        result
    }

    // sets stop flag
    fn cancel(&self, request_id: &str) {
        let mut st = self.status.lock().unwrap();
        match &st.active {
            Some((id, stop)) if id == request_id => stop.store(true, Ordering::Relaxed),
            _ => st.early_cancel = Some(request_id.to_string()),
        }
    }

    /// Drop the weights after IDLE_UNLOAD without a chat, freeing the memory and
    /// letting the UI show the model as asleep.
    pub fn spawn_idle_unload(self: Arc<Self>) {
        thread::spawn(move || {
            loop {
                thread::sleep(Duration::from_secs(30));
                let mut st = self.status.lock().unwrap();
                let idle = st.last_used.is_some_and(|t| t.elapsed() > IDLE_UNLOAD);
                if st.active.is_none() && st.loaded.is_some() && idle {
                    log::info!("unloading model after {}s idle", IDLE_UNLOAD.as_secs());
                    st.loaded = None;
                }
            }
        });
    }
}

/// Run one chat turn to completion, a stop, or a full context.
fn generate(
    model: &LlamaModel,
    prompt: &str,
    thinking: bool,
    s: &Sampling,
    stop: &AtomicBool,
    emit: &mut dyn FnMut(ChatEvent),
) -> Result<(), String> {
    // Phones pair a few fast cores with slow ones; past ~4 threads the slow
    // cores hold the fast ones back.
    let threads = thread::available_parallelism().map_or(4, |n| n.get().min(4)) as i32;
    let params = LlamaContextParams::default()
        .with_n_ctx(NonZeroU32::new(N_CTX))
        .with_n_batch(N_BATCH as u32)
        .with_n_threads(threads)
        .with_n_threads_batch(threads);
    let mut ctx = model
        .new_context(backend(), params)
        .map_err(|e| format!("Couldn't create a context: {e}"))?;

    let vocab = model.vocab();
    let tokens = vocab.tokenize(prompt.as_bytes(), false, true);
    if tokens.len() + 1 >= N_CTX as usize {
        return Err(format!(
            "This conversation is {} tokens, more than the {N_CTX} the on-device model can hold. Start a new chat.",
            tokens.len()
        ));
    }

    // Prompt, in batch-sized chunks. Only the last token needs logits.
    let mut batch = LlamaBatch::new(N_BATCH, 1);
    let last = tokens.len() - 1;
    for (c, chunk) in tokens.chunks(N_BATCH).enumerate() {
        batch.clear();
        for (j, &token) in chunk.iter().enumerate() {
            let i = c * N_BATCH + j;
            batch
                .add(token, i as i32, &[0], i == last)
                .map_err(|e| e.to_string())?;
        }
        ctx.decode(&mut batch)
            .map_err(|e| format!("Prompt failed: {e}"))?;
        if stop.load(Ordering::Relaxed) {
            return Ok(());
        }
    }

    // Same order llama-server applies them in.
    let seed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.subsec_nanos());
    let mut sampler = LlamaSampler::chain_simple([
        LlamaSampler::penalties(model.n_vocab(), 64, 1.0, 0.0, s.presence_penalty),
        LlamaSampler::top_k(s.top_k),
        LlamaSampler::top_p(s.top_p, 1),
        LlamaSampler::min_p(s.min_p, 1),
        LlamaSampler::temp(s.temperature),
        LlamaSampler::dist(seed),
    ]);

    let mut text = Utf8Stream::default();
    let mut split = ThinkSplitter::new(thinking);
    let mut send = |pieces: Vec<Piece>| {
        for p in pieces {
            emit(match p {
                Piece::Reasoning(t) => ChatEvent::Reasoning(t),
                Piece::Content(t) => ChatEvent::Content(t),
            });
        }
    };

    let mut pos = tokens.len();
    while pos < N_CTX as usize && !stop.load(Ordering::Relaxed) {
        let token = sampler.sample(&ctx, batch.n_tokens() - 1);
        if vocab.is_eog(token) {
            break;
        }
        // `special: true` so <think> and </think> come through as text.
        let piece = vocab.token_to_piece(token, true, None);
        send(split.push(&text.push(&piece)));

        batch.clear();
        batch
            .add(token, pos as i32, &[0], true)
            .map_err(|e| e.to_string())?;
        pos += 1;
        ctx.decode(&mut batch)
            .map_err(|e| format!("Generation failed: {e}"))?;
    }

    send(split.push(&text.flush()));
    send(split.flush());
    Ok(())
}

#[tauri::command]
pub fn list_models(engine: State<'_, Arc<Engine>>) -> Vec<ModelInfo> {
    engine.list()
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn chat(
    engine: State<'_, Arc<Engine>>,
    request_id: String,
    model: String,
    messages: Vec<ChatMessage>,
    thinking: bool,
    sampling: Sampling,
    on_event: Channel<ChatEvent>,
) -> Result<(), String> {
    let engine = Arc::clone(&engine);
    // Generation blocks for seconds to minutes; keep it off the async runtime.
    tauri::async_runtime::spawn_blocking(move || {
        let mut emit = |e: ChatEvent| {
            let _ = on_event.send(e);
        };
        engine.chat(
            request_id, &model, &messages, thinking, &sampling, &mut emit,
        )?;
        emit(ChatEvent::Done);
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancel(engine: State<'_, Arc<Engine>>, request_id: String) {
    engine.cancel(&request_id);
}

#[cfg(test)]
mod tests {
    use super::*;

    const DIRECT: Sampling = Sampling {
        temperature: 1.0,
        top_p: 1.0,
        top_k: 20,
        min_p: 0.0,
        presence_penalty: 2.0,
    };

    fn load() -> LlamaModel {
        let path = std::env::var("PLUMPEN_TEST_GGUF").expect("set PLUMPEN_TEST_GGUF to a .gguf");
        let params = LlamaModelParams::default().with_n_gpu_layers(999);
        LlamaModel::load_from_file(backend(), path, &params).expect("model loads")
    }

    fn user(text: &str) -> Vec<ChatMessage> {
        vec![ChatMessage {
            role: "user".into(),
            content: text.into(),
        }]
    }

    /// The Phase 0 check: a real model streams a coherent answer in-process.
    #[test]
    #[ignore = "loads a real model; run with PLUMPEN_TEST_GGUF=... cargo test --features engine -- --ignored"]
    fn real_model_answers_directly() {
        let model = load();
        let (mut content, mut reasoning, mut pieces) = (String::new(), String::new(), 0);
        let start = Instant::now();
        let prompt = chatml(&user("Say hello in exactly five words."), false);
        generate(
            &model,
            &prompt,
            false,
            &DIRECT,
            &AtomicBool::new(false),
            &mut |e| match e {
                ChatEvent::Content(t) => {
                    content += &t;
                    pieces += 1;
                }
                ChatEvent::Reasoning(t) => reasoning += &t,
                ChatEvent::Done => {}
            },
        )
        .unwrap();
        eprintln!(
            "reply: {content:?}\n{pieces} pieces in {:.2?}",
            start.elapsed()
        );
        assert!(!content.trim().is_empty());
        assert!(
            reasoning.is_empty(),
            "thinking off must not produce reasoning"
        );
    }

    /// Thinking on streams reasoning first, and the stop flag ends generation.
    #[test]
    #[ignore = "loads a real model"]
    fn real_model_thinks_and_stops() {
        let model = load();
        let stop = AtomicBool::new(false);
        let (mut reasoning, mut events) = (String::new(), 0);
        let prompt = chatml(&user("What is 17 * 23?"), true);
        generate(&model, &prompt, true, &DIRECT, &stop, &mut |e| {
            if let ChatEvent::Reasoning(t) = e {
                reasoning += &t;
            }
            events += 1;
            if events == 40 {
                stop.store(true, Ordering::Relaxed);
            }
        })
        .unwrap();
        eprintln!("reasoning: {reasoning:?}");
        assert!(!reasoning.trim().is_empty());
        assert!(events <= 41, "kept generating after stop: {events} events");
    }
}
