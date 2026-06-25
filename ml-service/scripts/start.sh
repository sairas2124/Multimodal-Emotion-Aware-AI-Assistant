#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ -f .env ]]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi

export MODELS_DIR="${MODELS_DIR:-$(cd "$ROOT/.." && pwd)/models}"

if ! command -v torchserve >/dev/null 2>&1; then
  echo "torchserve not found. Install ml-service/requirements.txt in your Python env first." >&2
  exit 1
fi

if ! command -v java >/dev/null 2>&1; then
  echo "Java 11+ is required for TorchServe but was not found on PATH." >&2
  echo "Install a JDK (e.g. brew install openjdk@17) and retry." >&2
  exit 1
fi

bash "$ROOT/scripts/build_mar.sh"

if torchserve --status 2>/dev/null | grep -q "TorchServe is currently running"; then
  echo "Stopping existing TorchServe instance..."
  torchserve --stop
  sleep 2
fi

echo "Starting TorchServe with MODELS_DIR=${MODELS_DIR}"
MODELS_DIR="$MODELS_DIR" torchserve --start \
  --model-store "$ROOT/model-store" \
  --models predict=predict.mar \
  --ts-config "$ROOT/config.properties"

echo ""
echo "Inference:  http://127.0.0.1:8080/predictions/predict"
echo "Health:     http://127.0.0.1:8080/ping"
echo "Management: http://127.0.0.1:8081/ping"
