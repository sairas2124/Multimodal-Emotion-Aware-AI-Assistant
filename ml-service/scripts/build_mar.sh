#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

mkdir -p model-store

python3 - <<'PY'
import torch
from pathlib import Path

path = Path("placeholder.pt")
torch.save({"ts_placeholder": True}, path)
print(f"Wrote {path.resolve()}")
PY

torch-model-archiver \
  --model-name predict \
  --version 1.0 \
  --serialized-file placeholder.pt \
  --handler handler/emotion_handler.py \
  --extra-files inference \
  --export-path model-store \
  --force

echo "Built ${ROOT}/model-store/predict.mar"
