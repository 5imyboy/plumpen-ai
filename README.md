# Plumpen

A local chat UI for [llama.cpp](https://github.com/ggml-org/llama.cpp)'s `llama-server`.
Nothing leaves the machine.

See [design-plan.md](design-plan.md) for the longer-term roadmap. This repo currently
implements item 1: the UI wrapper.

## Running

Two processes. Start the model server first:

```bash
./run.sh                 # llama-server on :8080, presets from models.ini
```

Then the UI:

```bash
cd app
npm install
npm run dev              # http://localhost:5173
```

The dev server also binds the LAN address it prints, so a phone on the same
network can open it.

### Desktop app (Tauri)

Needs Rust ([rustup](https://rustup.rs)) and Homebrew's `llama.cpp`.

```bash
cd app
npm run tauri:dev        # app window with hot reload (starts its own Vite)
npm run tauri:build      # src-tauri/target/release/bundle/macos/Plumpen.app
```

The app starts `llama-server` itself and stops it, model processes included, on
quit. If something already answers on :8080 (e.g. `./run.sh`), it reuses that and
leaves it running. Server output goes to
`~/Library/Logs/com.plumpen.ai/llama-server.log`.

### Mobile (Tauri, on-device)

The phone runs the model itself, with no Mac needed. llama.cpp is compiled into the
app (`app/src-tauri/src/engine/`). Android needs the NDK and a phone with USB
debugging on:

```bash
cd app
npm run tauri:android        # build, install and run on the connected phone
npm run tauri:dev:engine     # same engine, as a desktop window on the Mac
```

## Layout

```
run.sh        starts llama-server (Homebrew build, unmodified)
models.ini    model presets for llama-server's router
app/          the UI -- a plain Vite + React SPA
web/          plumpen.app website + privacy policy (Vite + React, Cloudflare Pages)
```

The website is separate from the app: `cd web && npm install && npm run dev`.

`app/src/lib/llama.ts` is the only module that talks to the network.
app/src-tauri desktop shell (Tauri 2); owns llama-server's lifetime
```

The UI imports inference only from `app/src/lib/inference.ts`, which today
forwards to `http.ts`, the only module that talks to the network.

## On "OpenAI-compatible"

`llama-server` speaks the OpenAI wire format — the same paths, JSON field names and
SSE framing. That is a *format*, not a destination: the server implements it itself
on localhost, no remote host is contacted and no API key exists. Once weights are
cached the app runs with the network off entirely.

The one time it touches the network is the first load of a model declared with
`hf-repo` in `models.ini`, which downloads weights from HuggingFace. Point that at a
local `.gguf` instead to avoid even that.

Because the dialect is standard, setting `VITE_LLAMA_URL` (see `app/.env.example`)
also points Plumpen at Ollama, vLLM or LM Studio.

## Reasoning models

Qwen3.5 and similar models stream their thinking separately, in
`delta.reasoning_content`. Plumpen renders it as a collapsible "Thought process"
block that auto-collapses once the real answer starts.

The **Thinking** toggle in the header controls whether the model thinks at all. It
defaults to **off**, sent as `chat_template_kwargs: {"enable_thinking": false}`.
This matters at small sizes: Qwen3.5-0.8B with thinking on does not reliably stop
reasoning and can generate indefinitely without ever producing an answer.

Note that llama-server's built-in `default` preset names no weights. Selecting it
makes the router spawn a nested router that never replies, so Plumpen filters out
any preset that specifies no model source.

## Development

```bash
cd app
npm test                 # SSE parser unit tests
npm run build            # typecheck + production bundle
npm run preview          # serve the built bundle
```

`vite.config.ts` sets `base: './'` so the built bundle uses relative asset paths.
Keep it that way: it is what allows the same bundle to run inside a desktop shell
(Tauri/Electron) later without a rewrite. For the same reason, put images in
`src/assets/` and `import` them rather than referencing `/public` paths by string.

## Verified against

`llama.cpp 0.4.1`, build `10964`, commit `b29c606e2` (Homebrew, macOS arm64).

The router endpoints (`/models/load`, `/models/sse`) are new and still changing
upstream. Plumpen deliberately uses only `/v1/chat/completions` and `/v1/models`,
which are the stable surface.
