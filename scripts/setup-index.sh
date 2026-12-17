#!/usr/bin/env bash
# Ubuntu / WSL, from the checkout root. Install only into ignored local storage.
set -euo pipefail
umask 077
mkdir -p private/readers
if ! command -v antiword >/dev/null; then
  (
    cd private/readers
    apt-get download antiword
    dpkg-deb -x antiword_*.deb .
  )
fi
python3 -m pip install --upgrade --target private/readers python-calamine==0.10.0
