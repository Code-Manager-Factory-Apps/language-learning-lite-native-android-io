#!/usr/bin/env bash
set -euo pipefail

# Uses the pinned local Tauri CLI resolved from package-lock.json via npm exec.
cd "$(dirname "$0")/.."
if [[ ! -x node_modules/.bin/tauri ]]; then
  echo "Install locked dependencies first: npm ci" >&2
  exit 1
fi
if [[ ! -d src-tauri/gen/android ]]; then
  npm exec -- tauri android init
else
  echo "Android project already exists; leaving generated files untouched."
fi
if [[ "${1:-}" == "--ios" ]]; then
  if [[ "$(uname -s)" != "Darwin" ]]; then echo "iOS project generation requires macOS and Xcode." >&2; exit 2; fi
  if [[ ! -d src-tauri/gen/apple ]]; then npm exec -- tauri ios init; else echo "Apple project already exists; leaving generated files untouched."; fi
fi
