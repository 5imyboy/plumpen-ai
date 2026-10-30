#!/bin/sh
# Regenerate every app icon from src/assets/MascotDefault.png (never modified).
# Run as `npm run icons`, which puts the Tauri CLI on PATH.
set -e
cd "$(dirname "$0")/.."

# 1. Crop to a 1333 px square centred on the bird, so it fills ~60% of the
#    Android adaptive icon instead of ~41%. Re-measure if the mascot art changes.
#    (Tauri's android_fg_scale does nothing in CLI 2.12; cropping is the knob.)
sips -c 1333 1333 --cropOffset 358 277 src/assets/MascotDefault.png \
  --out src-tauri/app-icon-fg.png >/dev/null

# 2. Everything else, driven by app-icon.json.
tauri icon src-tauri/app-icon.json
