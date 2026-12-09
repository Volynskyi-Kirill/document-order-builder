#!/usr/bin/env bash
set -euo pipefail

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # Load nvm so Node.js and npm resolve to the WSL installation rather than Windows PATH.
  . "$NVM_DIR/nvm.sh"
fi

for cmd in make flock node npm python3; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: required command '$cmd' was not found in WSL PATH." >&2
    exit 1
  fi
done

exec make index
