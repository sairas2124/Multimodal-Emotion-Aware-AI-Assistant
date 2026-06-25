import json
import logging
import sys
from pathlib import Path
from typing import Any

from ts.torch_handler.base_handler import BaseHandler

logger = logging.getLogger(__name__)


def _ensure_inference_on_path() -> None:
    """MAR extra-files land next to the handler inside the model archive."""
    handler_dir = Path(__file__).resolve().parent
    if str(handler_dir) not in sys.path:
        sys.path.insert(0, str(handler_dir))


class EmotionHandler(BaseHandler):
    """
    TorchServe custom handler for multimodal emotion inference.

    Accepts JSON with any subset of:
      - text (string)
      - image / image_b64 (base64-encoded image bytes)
      - audio / audio_b64 (base64-encoded audio bytes)

    Returns only modalities that were provided and successfully inferred.
    """

    def initialize(self, context):
        _ensure_inference_on_path()
        from inference.engine import EmotionInferenceEngine, resolve_models_dir

        properties = context.system_properties if context else {}
        models_dir = resolve_models_dir(properties.get("MODELS_DIR"))
        logger.info("Loading emotion models from %s", models_dir)
        self.engine = EmotionInferenceEngine(models_dir)

    def _parse_row(self, row: dict[str, Any]) -> dict[str, Any]:
        body = row.get("body") or row.get("data")
        if body is None:
            return {}

        if isinstance(body, (bytes, bytearray)):
            body = body.decode("utf-8")

        if isinstance(body, str):
            body = body.strip()
            if not body:
                return {}
            return json.loads(body)

        if isinstance(body, dict):
            return body

        return {}

    def preprocess(self, data):
        if not data:
            return [{}]

        try:
            return [self._parse_row(data[0])]
        except json.JSONDecodeError:
            logger.warning("Request body is not valid JSON")
            return [{}]
        except Exception:
            logger.exception("Failed to preprocess request")
            return [{}]

    def inference(self, payloads, *args, **kwargs):
        results = []
        for payload in payloads:
            if not payload:
                results.append({})
                continue
            results.append(self.engine.predict_payload(payload))
        return results

    def postprocess(self, data):
        return data
