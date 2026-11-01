# Project Overview
I want to make my own version of a local AI model. I don't have the experience or tools to make something like that from scratch, so I want to fork and customize llama.cpp. I'll make my own UI wrapper so the project feels unique, then I'll experiment with creating my own optimizations and speedups.

After that, I'll add various extra features as I see fit.

# Feature Checklist
1. [ ] UI wrapper for llama server (Plumpen)
2. [ ] Accessible via multiple devices (laptop + phone)
3. [ ] Experiment with speedups and optimizations
4. [ ] Experiment with training AI (discard if too large in scope)

## 1. UI Wrapper

### Mascot
- [x] on front page
- [x] below every message in active thread
- [x] sleeping after model is unloaded
- [x] wakes up on user input after sleep
- [x] speaks while model is outputting response
- [x] thinks while model is thinking


## 2. Multi Device Accessibility

Shell: Tauri 2 for desktop, iOS and Android. Every device runs the model itself,
and a phone-to-Mac connection is a later enhancement.

### Shared
 - [x] inference facade (`src/lib/inference.ts`) so the UI is backend-agnostic

### Desktop
 - [x] Tauri shell
 - [x] app starts/stops llama-server (reuses one already running)

### Mobile
 - [x] spike: llama.cpp in-process on a real phone (2B model). Passes on Mac and Galaxy S24+; no iPhone to test
 - [x] on-device engine (Rust, `llama-cpp-2`) with streaming, stop, idle unload
 - [x] streaming `<think>` splitter + tests
 - [ ] runtime CPU selection (`llama-cpp-2` `dynamic-backends`) so new phones get i8mm/SVE2 and older ones don't crash; needed before a public release
 - [ ] Google Play
 - [ ] App Store
 - [ ] Mobile Connection Option
 - [ ] alternate app icons: pink (default) or borderless, picked from the icon's long-press menu
   - Android: two `<activity-alias>` launcher entries with different icons, one enabled at a time; a long-press shortcut flips them; `icons.sh` generates both sets
   - catch: switching can drop the pinned home-screen icon (launchers see it as uninstall + install); iOS needs `setAlternateIconName` separately
   - a transparent background was tested on the S24+: works, but pink stays the default for readability on any wallpaper

### Unify desktop and mobile on the engine
 - [ ] desktop app uses the engine (`inference.ts` + `engine` feature on by default)
 - [ ] have engine request downloads for new models when there is none
 - [ ] remove `src-tauri/src/server/` (launcher + watchdog)
 - [ ] keep `http.ts` for browser dev (`npm run dev` + `./run.sh`) and the Mobile Connection Option
 - [ ] engine reuses earlier turns instead of re-reading the whole chat (`llama-server` does this today)

### Universal Features
- [x] model manager (download, delete models)
  - [ ] track model memory (and have custom mascots to match)
- [ ] report inappropriate content
  - [ ] send report info via a form, which sends to a cloudflare worker and a D1 cloudflare database
  - [ ] test qwen with bad inputs, add prompt guardrails if needed.

Known limit: the chat template is Qwen3.5-only (`prompt.rs`), so other model
families need their own.


## 3. Speedups and Optimizations

### Functional
- [ ] model held in memory twice on Android (~1.26 GB heap + ~1.24 GB mmap of the .gguf on the S24+); try `use_mmap=false`, measure before/after
- [ ] GPU offload on Android (Adreno OpenCL backend); CPU-only today, phone gets warm on long replies
- [ ] decide on optimal cache size
- [ ] cache fill failure (stop session, compact, delete oldest tokens)
  - [ ] behavior depends on cache size


## 4. Experimentations with Training

