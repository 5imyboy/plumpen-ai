//! The model catalog, and everything that changes the models folder: download
//! (with resume and cancel), and delete. `src/components/ModelManager.tsx` is
//! the screen for it.
//!
//! A download goes to `<id>.gguf.part` and is renamed to `<id>.gguf` only once
//! every byte has arrived, so a half-finished file never shows up as a model.
//! If a `.part` is already there, the download resumes from where it stopped
//! (HTTP Range request), which matters for 1-3 GB files on a phone connection.

use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::State;
use tauri::ipc::Channel;

use super::Engine;

/// One downloadable model. `id` is also the file name: `models/<id>.gguf`.
pub struct CatalogEntry {
    pub id: &'static str,
    pub name: &'static str,
    /// HuggingFace repository the file comes from.
    pub repo: &'static str,
    /// Exact file size in bytes, used for the free-space check and to verify
    /// the download is complete.
    pub size: u64,
    /// Phone RAM below which the model will probably fail to load or get the app
    /// killed. Weights end up in memory about twice on Android today (~2.6 GB for
    /// the 2B model; see design-plan item 3), plus the OS needs 3-4 GB itself.
    pub min_ram_gb: u64,
    pub note: &'static str,
}

/// Sizes checked against huggingface.co on 2026-10-28.
pub const CATALOG: &[CatalogEntry] = &[
    CatalogEntry {
        id: "Qwen3.5-2B-Q4_K_M",
        name: "Qwen3.5 2B",
        repo: "unsloth/Qwen3.5-2B-GGUF",
        size: 1_280_835_840,
        min_ram_gb: 6,
        note: "Recommended. Good balance of quality and speed.",
    },
    CatalogEntry {
        id: "Qwen3.5-0.8B-Q8_0",
        name: "Qwen3.5 0.8B",
        repo: "ggml-org/Qwen3.5-0.8B-GGUF",
        size: 833_592_096,
        min_ram_gb: 4,
        note: "Smallest and fastest. Keep Thinking off: at this size it may never stop.",
    },
    CatalogEntry {
        id: "Qwen3.5-4B-Q4_K_M",
        name: "Qwen3.5 4B",
        repo: "unsloth/Qwen3.5-4B-GGUF",
        size: 2_740_937_888,
        min_ram_gb: 10,
        note: "Best answers, slowest. Needs a high-end phone.",
    },
];

fn entry(id: &str) -> Result<&'static CatalogEntry, String> {
    CATALOG
        .iter()
        .find(|e| e.id == id)
        .ok_or_else(|| format!("Unknown model: {id}"))
}

fn url(e: &CatalogEntry) -> String {
    format!("https://huggingface.co/{}/resolve/main/{}.gguf", e.repo, e.id)
}

/// Active downloads by model id, each with its cancel flag.
pub type Downloads = Mutex<HashMap<String, Arc<AtomicBool>>>;

// ---------------------------------------------------------------- UI shapes

/// Same shape as `Catalog` in src/lib/types.ts.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    /// None if the platform didn't tell us.
    total_ram_bytes: Option<u64>,
    free_disk_bytes: Option<u64>,
    models: Vec<CatalogModel>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogModel {
    id: &'static str,
    name: &'static str,
    note: &'static str,
    size_bytes: u64,
    min_ram_gb: u64,
    /// "downloaded" | "downloading" | "partial" (a stopped download that can
    /// resume) | "available".
    state: &'static str,
    /// Bytes already on disk for a partial or running download.
    downloaded_bytes: u64,
    /// None when total RAM is unknown.
    fits_memory: Option<bool>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    done_bytes: u64,
    total_bytes: u64,
}

// ---------------------------------------------------------------- engine side

impl Engine {
    fn catalog(&self) -> Catalog {
        let ram = total_ram_bytes();
        let downloading = self.downloads.lock().unwrap();
        let models = CATALOG
            .iter()
            .map(|e| {
                let file = self.models_dir.join(format!("{}.gguf", e.id));
                let part_bytes = fs::metadata(part_path(&file)).map(|m| m.len()).unwrap_or(0);
                let (state, downloaded_bytes) = if file.is_file() {
                    ("downloaded", e.size)
                } else if downloading.contains_key(e.id) {
                    ("downloading", part_bytes)
                } else if part_bytes > 0 {
                    ("partial", part_bytes)
                } else {
                    ("available", 0)
                };
                CatalogModel {
                    id: e.id,
                    name: e.name,
                    note: e.note,
                    size_bytes: e.size,
                    min_ram_gb: e.min_ram_gb,
                    state,
                    downloaded_bytes,
                    fits_memory: ram.map(|r| r >= e.min_ram_gb * GIB),
                }
            })
            .collect();
        Catalog {
            total_ram_bytes: ram,
            free_disk_bytes: free_disk_bytes(&self.models_dir),
            models,
        }
    }

    fn download(&self, id: &str, progress: &mut dyn FnMut(u64, u64)) -> Result<(), String> {
        let e = entry(id)?;
        let dest = self.models_dir.join(format!("{id}.gguf"));
        if dest.is_file() {
            return Ok(());
        }

        let stop = Arc::new(AtomicBool::new(false));
        {
            let mut active = self.downloads.lock().unwrap();
            if active.contains_key(id) {
                return Err(format!("{} is already downloading.", e.name));
            }
            active.insert(id.to_string(), Arc::clone(&stop));
        }

        let result = (|| {
            let have = fs::metadata(part_path(&dest)).map(|m| m.len()).unwrap_or(0);
            let needed = e.size.saturating_sub(have);
            if let Some(free) = free_disk_bytes(&self.models_dir) {
                // Keep some room spare so the phone itself doesn't run out.
                if free < needed + 200 * MIB {
                    return Err(format!(
                        "Not enough storage: {} needs {}, {} free.",
                        e.name,
                        human(needed),
                        human(free)
                    ));
                }
            }
            fetch(&url(e), &dest, e.size, &stop, progress)
        })();

        self.downloads.lock().unwrap().remove(id);
        result
    }

    fn cancel_download(&self, id: &str) {
        if let Some(stop) = self.downloads.lock().unwrap().get(id) {
            stop.store(true, Ordering::Relaxed);
        }
    }

    /// Remove the model file and any partial download. Unloads it first if it
    /// is the loaded model, but refuses while a reply is being generated.
    fn delete(&self, id: &str) -> Result<(), String> {
        let e = entry(id)?;
        if self.downloads.lock().unwrap().contains_key(id) {
            return Err(format!("Cancel the {} download first.", e.name));
        }
        {
            let mut st = self.status.lock().unwrap();
            if st.loaded.as_ref().is_some_and(|(loaded, _)| loaded == id) {
                if st.active.is_some() {
                    return Err("Stop the current reply first.".into());
                }
                st.loaded = None;
            }
        }
        let file = self.models_dir.join(format!("{id}.gguf"));
        for path in [part_path(&file), file] {
            match fs::remove_file(&path) {
                Ok(()) => {}
                Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
                Err(err) => return Err(format!("Couldn't delete {}: {err}", path.display())),
            }
        }
        Ok(())
    }
}

fn part_path(dest: &Path) -> PathBuf {
    let mut name = dest.as_os_str().to_owned();
    name.push(".part");
    PathBuf::from(name)
}

/// Download `url` into `dest`, resuming from `<dest>.part` if it exists.
/// Returns Err("cancelled") if `stop` is set; the .part file is kept so the next
/// attempt resumes.
fn fetch(
    url: &str,
    dest: &Path,
    expected: u64,
    stop: &AtomicBool,
    progress: &mut dyn FnMut(u64, u64),
) -> Result<(), String> {
    let part = part_path(dest);
    let mut have = fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    if have > expected {
        // Not the file we think it is; start over.
        fs::remove_file(&part).map_err(|e| e.to_string())?;
        have = 0;
    }

    if have < expected {
        let agent = ureq::Agent::config_builder()
            .timeout_connect(Some(Duration::from_secs(30)))
            .timeout_recv_response(Some(Duration::from_secs(30)))
            // A connection that goes silent errors out instead of hanging forever,
            // which also keeps Cancel responsive.
            .timeout_per_read(Some(Duration::from_secs(30)))
            .build()
            .new_agent();
        let mut request = agent.get(url);
        if have > 0 {
            request = request.header("Range", &format!("bytes={have}-"));
        }
        let response = request.call().map_err(|e| format!("Download failed: {e}"))?;

        let mut file = match response.status().as_u16() {
            // The server honoured the Range header: append.
            206 => OpenOptions::new().append(true).open(&part),
            // Full file from the start (no partial, or Range ignored).
            200 => {
                have = 0;
                File::create(&part)
            }
            code => return Err(format!("Download failed: server answered {code}")),
        }
        .map_err(|e| format!("Couldn't write {}: {e}", part.display()))?;

        let mut reader = response.into_body().into_reader();
        let mut buf = vec![0u8; 256 * 1024];
        let mut last_report = Instant::now();
        progress(have, expected);
        loop {
            if stop.load(Ordering::Relaxed) {
                return Err("cancelled".into());
            }
            let n = reader
                .read(&mut buf)
                .map_err(|e| format!("Download interrupted: {e}. Try again to resume."))?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n])
                .map_err(|e| format!("Couldn't write the model file: {e}"))?;
            have += n as u64;
            if last_report.elapsed() >= Duration::from_millis(250) {
                progress(have, expected);
                last_report = Instant::now();
            }
        }
        file.sync_all().map_err(|e| e.to_string())?;
    }

    if have != expected {
        return Err(format!(
            "Download incomplete ({} of {}). Try again to resume.",
            human(have),
            human(expected)
        ));
    }
    fs::rename(&part, dest).map_err(|e| format!("Couldn't finish the download: {e}"))?;
    progress(have, expected);
    Ok(())
}

// ---------------------------------------------------------------- device info

const MIB: u64 = 1024 * 1024;
const GIB: u64 = 1024 * MIB;

fn human(bytes: u64) -> String {
    if bytes >= GIB {
        format!("{:.1} GB", bytes as f64 / GIB as f64)
    } else {
        format!("{} MB", bytes / MIB)
    }
}

/// Space available to this app in the filesystem holding `dir`.
fn free_disk_bytes(dir: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let path = std::ffi::CString::new(dir.as_os_str().as_bytes()).ok()?;
    let mut stat: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(path.as_ptr(), &mut stat) } != 0 {
        return None;
    }
    #[allow(clippy::unnecessary_cast)] // the field types differ between platforms
    Some(stat.f_bavail as u64 * stat.f_frsize as u64)
}

/// Total physical RAM of the device.
#[cfg(any(target_os = "linux", target_os = "android"))]
fn total_ram_bytes() -> Option<u64> {
    let info = fs::read_to_string("/proc/meminfo").ok()?;
    let line = info.lines().find(|l| l.starts_with("MemTotal:"))?;
    let kb: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
    Some(kb * 1024)
}

/// Total physical RAM of the device.
#[cfg(target_vendor = "apple")]
fn total_ram_bytes() -> Option<u64> {
    let mut bytes: u64 = 0;
    let mut len = std::mem::size_of::<u64>();
    let rc = unsafe {
        libc::sysctlbyname(
            c"hw.memsize".as_ptr(),
            (&mut bytes as *mut u64).cast(),
            &mut len,
            std::ptr::null_mut(),
            0,
        )
    };
    (rc == 0).then_some(bytes)
}

// ---------------------------------------------------------------- commands

#[tauri::command]
pub fn model_catalog(engine: State<'_, Arc<Engine>>) -> Catalog {
    engine.catalog()
}

/// Resolves when the download finishes, fails, or is cancelled ("cancelled").
#[tauri::command]
pub async fn download_model(
    engine: State<'_, Arc<Engine>>,
    id: String,
    on_progress: Channel<Progress>,
) -> Result<(), String> {
    let engine = Arc::clone(&engine);
    // A download takes minutes; keep it off the async runtime.
    tauri::async_runtime::spawn_blocking(move || {
        engine.download(&id, &mut |done_bytes, total_bytes| {
            let _ = on_progress.send(Progress { done_bytes, total_bytes });
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cancel_download(engine: State<'_, Arc<Engine>>, id: String) {
    engine.cancel_download(&id);
}

#[tauri::command]
pub fn delete_model(engine: State<'_, Arc<Engine>>, id: String) -> Result<(), String> {
    engine.delete(&id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn part_path_appends() {
        assert_eq!(
            part_path(Path::new("/m/Qwen3.5-2B-Q4_K_M.gguf")),
            PathBuf::from("/m/Qwen3.5-2B-Q4_K_M.gguf.part")
        );
    }

    #[test]
    fn catalog_ids_are_unique_and_safe() {
        for (i, e) in CATALOG.iter().enumerate() {
            assert!(!e.id.contains(['/', '\\']) && !e.id.starts_with('.'), "{}", e.id);
            assert!(CATALOG[i + 1..].iter().all(|o| o.id != e.id), "duplicate {}", e.id);
        }
    }

    #[test]
    fn device_info_is_readable_here() {
        assert!(total_ram_bytes().is_some_and(|r| r > GIB));
        assert!(free_disk_bytes(Path::new(".")).is_some());
    }

    /// Downloads a small real file twice: once interrupted (by pre-seeding a
    /// partial file), once complete, and checks both give identical bytes.
    #[test]
    #[ignore = "uses the network"]
    fn resume_produces_the_same_file() {
        // A small, stable file in one of the catalog repos.
        let url = "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/README.md";
        let dir = std::env::temp_dir().join(format!("plumpen-dl-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let never = AtomicBool::new(false);
        let len = |p: &Path| fs::metadata(p).unwrap().len();

        let full = dir.join("full.gguf");
        let size = ureq::head(url).call().unwrap().headers()["content-length"]
            .to_str()
            .unwrap()
            .parse::<u64>()
            .unwrap();
        fetch(url, &full, size, &never, &mut |_, _| {}).unwrap();
        assert_eq!(len(&full), size);

        // Seed a .part with the first third, as if a download had been cut off.
        let resumed = dir.join("resumed.gguf");
        let bytes = fs::read(&full).unwrap();
        fs::write(part_path(&resumed), &bytes[..bytes.len() / 3]).unwrap();
        let mut first_report = None;
        fetch(url, &resumed, size, &never, &mut |done, _| {
            first_report.get_or_insert(done);
        })
        .unwrap();
        assert_eq!(first_report, Some(bytes.len() as u64 / 3), "did not resume");
        assert_eq!(fs::read(&resumed).unwrap(), bytes);
        assert!(!part_path(&resumed).exists());

        fs::remove_dir_all(&dir).unwrap();
    }
}
