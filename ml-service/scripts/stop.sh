#!/usr/bin/env bash
set -euo pipefail

if command -v torchserve >/dev/null 2>&1; then
  torchserve --stop || true
  echo "TorchServe stopped."
else
  echo "torchserve command not found; nothing to stop."
fi
