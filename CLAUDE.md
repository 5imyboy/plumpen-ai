# Working in this repo

Plumpen is a UI wrapper around llama.cpp's `llama-server`. See
[design-plan.md](design-plan.md) for the roadmap and [README.md](README.md) for
how to run it.

## Architecture in one line

`llama-server` (Homebrew, unmodified) serves HTTP on :8080; `app/` is a plain
Vite + React SPA that talks to it. In the browser that is two processes; the
Tauri desktop app (`app/src-tauri/`) spawns and stops `llama-server` itself, but
the UI still talks plain HTTP to it.

**llama.cpp is not forked.** Everything item 1 needs is already exposed over
HTTP, so this is a pure client. A fork becomes necessary at item 2
(optimizations), the first item requiring C++/Metal changes.

## Portability rules — do not break these

The desktop shell (Tauri or Electron) is deliberately deferred, not abandoned.
These five rules are what keep that port an afternoon's work instead of a
rewrite, and they cost nothing while they hold:

1. `base: './'` in `vite.config.ts`. Absolute asset paths 404 under `file://`.
2. No router. If one is ever needed, hash-based only — `history.pushState`
   breaks outside an HTTP origin.
3. No SSR framework. A server-rendered app has no static bundle to wrap.
4. No Node APIs (`fs`, `path`, `process`) in app code.
5. All network access stays in `src/lib/http.ts`, and the UI imports inference
   only from `src/lib/inference.ts`. The on-device mobile engine plugs
   in behind that facade with the same signatures.

Corollary for images: put them in `src/assets/` and `import` them, so Vite
hashes and rewrites the URLs. Files in `public/` are referenced by absolute path
and break in a packaged app.

## llama-server facts worth not rediscovering

Probed against **0.4.1, build 10964, commit `b29c606e2`** (macOS arm64).

**CORS is already handled.** The server answers `OPTIONS` preflight and sets
`Access-Control-Allow-Origin: *`, so plain browser `fetch` works from a page,
a Tauri WKWebView and Electron alike. No native HTTP bridge is needed.

**Reasoning models stream two channels.** Qwen3.5 puts thinking in
`delta.reasoning_content` and the answer in `delta.content`. Rendering only
`content` yields a blank reply. Both must be handled.

**Thinking defaults off.** Sent as `chat_template_kwargs: {"enable_thinking":
false}` — verified to be the switch that actually works per-request.
`reasoning_budget` in the request body is silently ignored; it is a CLI flag
only. This matters: Qwen3.5-0.8B with thinking on does not converge. Asked to
"say hello in exactly 5 words" it produced 2000 reasoning tokens and no answer.

**The `default` preset is a trap.** It names no weights. Loading it makes the
router spawn a *nested router* that never serves a completion, so the request
hangs forever with no error. `getModels()` filters out any preset whose
`status.args` contain no `--hf-repo`/`-hf`/`--model`/`-m`.

**Model status vocabulary** is richer than loaded/unloaded: also `sleeping`
(resident but idle, from `--sleep-idle-seconds`) and `loading`. `sleeping`
counts as ready — see `isResident()`.

**Router mode changes some endpoints.** `/slots` requires the model named:
`/slots?model=<id>`. Without it you get a 400, not a list.

**Stick to the stable surface.** Only `/v1/chat/completions` and `/v1/models`
are used. The router endpoints (`/models/load`, `/models/sse`) are new and still
changing upstream, and Homebrew updates llama.cpp frequently.

## Gotchas in our own code

- **Never use `EventSource`** for streaming — it is GET-only and cannot carry a
  JSON body. Streaming is `fetch` + `response.body.getReader()` + `TextDecoder`.
- **SSE frames split across chunk boundaries.** `SSEParser` holds the trailing
  partial; `sse.test.ts` covers this down to one-character slices. Any change
  there must keep those tests green.
- **Stop is `AbortController.abort()`.** Dropping the connection is what makes
  llama-server cancel generation and free the slot; there is no cancel endpoint.
  An abort surfaces as a thrown exception — check `signal.aborted` before
  treating it as a failure.
- `useChat.send` snapshots history into a local before `setState`, because
  reading it back from state would race the update.

## Desktop shell (`app/src-tauri/`)

- Desktop-only code lives in `src-tauri/src/server/`, next to `engine/`;
  `lib.rs` and `main.rs` stay at the top because they are the crate's entry
  points (`lib.rs` is the whole app on mobile).
- `server/mod.rs` duplicates `run.sh`'s flags. **Keep them in sync.**
- It spawns `llama-server` under a small `/bin/sh` watchdog
  (`server/watchdog.sh`, embedded with `include_str!`), in its own process
  group. Router mode runs each model as a child
  process, so stopping only the router would orphan a multi-GB model process.
  `RunEvent::Exit` only fires on a normal quit; the watchdog also cleans up after
  Ctrl+C in `tauri dev`, dev rebuilds and crashes (it polls the app's pid).
  Verified both ways with a model loaded: nothing left within ~2 s.
- Send the router **one** SIGTERM. A second one makes it skip its cleanup
  ("Received second interrupt"); the watchdog SIGKILLs the group only afterwards,
  at most 5 s later. If that limit is ever hit, `llama-server.log` gets a
  `watchdog: ... still running 5s after SIGTERM` line: the cue to retune it and
  `stop()`'s 7 s (which must stay longer).
- If :8080 already answers `/health`, it reuses that server and never stops it.
- Finder-launched apps get a minimal PATH, so the binary is looked up in
  `/opt/homebrew/bin` and `/usr/local/bin` before `$PATH`.
- `strictPort` is on: `tauri:dev` starts its own Vite on :5173 and fails if
  `npm run dev` is already running.

## On-device engine (`app/src-tauri/src/engine/`)

Phones cannot run llama-server (iOS forbids subprocesses), so mobile links
llama.cpp in-process through the `llama-cpp-2` crate and the UI reaches it via
Tauri commands (`src/lib/llmEngine.ts`). `inference.ts` picks the backend at build
time.

- Behind the `engine` cargo feature so desktop builds skip compiling llama.cpp.
  Mobile builds **must** pass `--features engine`; `lib.rs` has a
  `compile_error!` guard. The npm scripts already do.
- **Different llama.cpp from desktop.** `llama-cpp-2` 0.1.159 vendors its own
  copy; Homebrew's is separate. A behaviour verified on one is not verified on
  the other.
- **The chat template is hand-written** (`prompt.rs`). llama.cpp's C API only has
  a heuristic template matcher that ignores `enable_thinking`. Thinking on =
  prompt ends in `<think>\n`; off = `<think>\n\n</think>\n\n`, exactly as the
  GGUF's own Jinja template does. Changing model family means re-checking
  against that model's `tokenizer.chat_template`.
- **`<think>` tags split across tokens**, and so do UTF-8 characters.
  `think.rs` and `utf8.rs` hold partials back; their tests feed one character /
  one byte at a time. Keep them green.
- **The `invoke('chat')` promise can resolve before the last channel messages
  arrive.** The engine always ends with a `done` event and `llmEngine.ts` waits for
  it. Do not "simplify" that away.
- Stop = the `cancel` command setting a flag checked between tokens. A cancel
  that beats its chat to the engine is remembered (`early_cancel`).
- Context is 4096 tokens (`N_CTX`), smaller than desktop's 8192 for phone
  memory. Weights unload after 300 s idle, matching `--sleep-idle-seconds`.
- **Cargo config lives in `app/.cargo/config.toml`, not `src-tauri/.cargo/`.**
  Cargo finds it from the directory it is *run from*, and the Tauri CLI runs
  cargo from `app/`. In `src-tauri/` it was silently ignored by every Android
  build. It sets:
  - `GGML_CPU_ARM_ARCH=armv8.2-a+dotprod`. Without it Q4_K_M is several times
    slower; a phone lacking dotprod would crash. Runtime CPU selection
    (`dynamic-backends`) is planned before a public release.
  - `ANDROID_API_LEVEL=28` and a versioned bindgen target. NDK 30 rejects the
    bare `aarch64-linux-android` triple ("Unversioned target triples are not
    supported"). Keep 28 equal to `minSdkVersion` in `tauri.conf.json` and
    `gen/android/app/build.gradle.kts`.
- **Safe areas on Android are native, not CSS.** `MainActivity.kt` pads the web
  view by the system bar, cutout and keyboard insets, and hard-codes `--bg` for
  the gaps, so change both together if the background changes. iOS will need
  `viewport-fit=cover` plus `env(safe-area-inset-*)`. `tauri android init` may
  overwrite this, like the signing block.
- **Back closes the top panel, then asks twice before leaving** (`MainActivity.kt`).
  It runs `window.plumpenBack()`, which closes the most recently opened panel
  (`useCloseOnBack` in the Models panel, report form and sidebar drawer); only
  if that returns false does it show the native "press back again" toast. A new
  panel or popup should call `useCloseOnBack` too. Tauri's `AppPlugin` has its own
  back callback; with no JS `onBackButtonPress` listener and no page history it
  hands the press on to ours. Don't use `onBackButtonPress`: it would take over
  back entirely, bypassing this.
- **Drawer swipe** (`useDrawerSwipe.ts`, `@use-gesture/react` bound to `window`):
  never turn on `filterTaps`. It adds a click blocker to the whole window that
  drops every mouse click, and any tap on something the hook ignores. Read a
  flick from `swipe`, not `velocity`; velocity is 0 by the time the finger lifts.
- **Icons:** `npm run icons` runs `scripts/icons.sh`, which regenerates every
  icon from `MascotDefault.png` (never modified):
  1. `sips` crops it to a 1333 px square centred on the bird
     (`--cropOffset 358 277`), so the bird fills ~60% of the Android adaptive
     icon instead of ~41%. Re-measure if the mascot art changes.
     `android_fg_scale` does nothing in Tauri CLI 2.12; cropping is the knob.
  2. `tauri icon src-tauri/app-icon.json`: `#ffd0d0` adaptive/iOS background
     and the crop as the Android foreground. Legacy Android, desktop and iOS
     icons use the uncropped mascot.

  **No themed-icon (monochrome) layer, on purpose**, so launchers keep the
  coloured icon when themed icons are on. Android draws that layer as a flat
  silhouette in the theme colour (alpha only), so colours and detail never
  show. A plain silhouette, a per-pixel strength map, and a `mipmap-night-*`
  dark-mode variant were all tried and dropped. A transparent Android
  background (`android_bg` with a transparent PNG) also works, but pink stays
  the default; switchable icons are planned in design-plan.md. Note that
  setting `android_bg` makes Tauri build the legacy icons from the cropped
  foreground too.

  The crop is git-ignored. `tauri icon` only writes into `gen/android/` once
  that project exists, and `tauri android init` resets the launcher icon to
  Tauri's logo, so run `npm run icons` after it. It also rewrites `icon.icns`
  with byte-only changes; restore that file if the mascot didn't change.
- **Release signing** (Play uploads): the upload key is `plumpen-upload.jks` at
  the repo root, git-ignored, **never commit it**. Passwords live in
  `~/.gradle/gradle.properties` (`PLUMPEN_UPLOAD_STORE_PASSWORD`, optional
  `_KEY_PASSWORD`, `_KEY_ALIAS`, `_STORE_FILE`); see the top of
  `gen/android/app/build.gradle.kts`. Release builds check this first because
  AGP otherwise dies with a bare `NullPointerException`. Bundle:
  `npx tauri android build --aab --features engine --target aarch64`. Bump
  `version` in `tauri.conf.json` before every upload; Play rejects a reused
  versionCode.
- **Model downloads** (`engine/models.rs`, UI in `ModelManager.tsx` +
  `useModelStore.ts`): a fixed `CATALOG` of HuggingFace files; the UI can only
  ask for a catalog id, never a URL. A download writes `<id>.gguf.part` and
  renames it only when every byte has arrived, so a half file never shows up as
  a model; a leftover `.part` resumes via an HTTP Range request. HTTP is `ureq`
  with bundled root certificates (rustls + webpki-roots), so it behaves the
  same on Android, iOS and macOS. `timeout_per_read` keeps a dead connection
  from hanging (and keeps Cancel responsive). The catalog's `min_ram_gb` values
  assume today's ~2x memory use on Android; revisit after the item 3 fix.
  Network test: `cargo test --features engine -- --ignored resume`.
- Android dev builds are `com.plumpen.ai.debug`; models go in
  `/data/user/0/com.plumpen.ai.debug/models/`. Besides the Models screen, a
  model can be copied in over USB: `adb push` to `/data/local/tmp/`, then
  `adb shell run-as com.plumpen.ai.debug cp ...` into that folder.
- Test on the Mac first: `npm run tauri:dev:engine` runs the desktop app on the
  in-process engine, reading models from
  `~/Library/Application Support/com.plumpen.ai/models/`. Real-model tests:
  `PLUMPEN_TEST_GGUF=<path> cargo test --features engine -- --ignored --test-threads=1`.

## Content reports (`worker/`)

The Report link under each reply opens `ReportForm.tsx`, and `sendReport` in
`http.ts` posts to a Cloudflare Worker at `reports.plumpen.app`, which saves to a
D1 database. This is the only code in the app that sends anything about a chat
online, and only when the user sends a report.

- **No user id or IP address, on purpose.** A report is about what the model did.
  The rate limit is one shared counter (10 a minute per Cloudflare location), not
  per person. `web/src/PrivacyPage.tsx` promises exactly this, and lists every
  field, so change it whenever `Report` changes.
- **The address is permanent.** Installed apps can't be repointed, so keep
  `reports.plumpen.app` alive if the Worker ever moves.
- Field limits are duplicated in `worker/src/index.ts` and `src/lib/report.ts`.
- Local test: in `worker/`, `npm run db:local` once, then `npm run dev` (:8787);
  run the app with `VITE_REPORT_URL=http://localhost:8787`. The local limiter's
  count survives a restart, so a burst test can 429 the next minute's tests.

## Commands

```bash
./run.sh                 # llama-server :8080
cd app && npm run dev    # UI on :5173, also bound to the LAN
cd app && npm test       # SSE parser unit tests (no model needed)
cd app && npm run build  # typecheck + bundle
cd app && npm run lint
cd app && npm run tauri:dev    # desktop app (needs Rust)
cd app && npm run tauri:build  # Plumpen.app
cd app && npm run tauri:dev:engine   # desktop app on the on-device engine
cd app && npm run tauri:android      # phone over USB (needs NDK + adb)
cd app/src-tauri && cargo test --features engine   # think/utf8/prompt tests
```

## Testing without burning GPU

Driving the real model is expensive and makes the machine hot. Most UI behaviour
can be verified with no inference at all by seeding `localStorage` under the key
`plumpen:conversations` and reloading, and by intercepting
`**/v1/chat/completions` to exercise the error path. Reserve live generation for
the things that genuinely need it: incremental painting and stop/slot-release.

## Conventions

- Commit subjects short (~50 chars); put the reasoning in docs like this file,
  not in the commit body.
- Make explanations simple, as if the user has only a basic understanding of the code and tools being used. If you need to use technical terms, define them in the same message.
