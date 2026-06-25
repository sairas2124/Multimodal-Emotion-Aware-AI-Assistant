import base64
import io
import json
import logging
import os
from pathlib import Path
from typing import Any

import cv2
import librosa
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from transformers import AutoModelForSequenceClassification, AutoTokenizer
from torchvision import models

from .audio_cnn import AudioCNN

logger = logging.getLogger(__name__)

TEXT_LABELS = {0: "NEGATIVE", 1: "NEUTRAL", 2: "POSITIVE"}
IMAGE_LABELS = {
    0: "Angry",
    1: "Disgust",
    2: "Fear",
    3: "Happy",
    4: "Sad",
    5: "Surprise",
    6: "Neutral",
}


def _prediction_from_probs(probs: torch.Tensor, label_map: dict[int, str]) -> dict[str, Any]:
    idx = int(torch.argmax(probs).item())
    confidence = float(probs[idx].item())
    return {
        "label": label_map[idx],
        "confidence": round(confidence, 4),
        "probabilities": {
            label_map[i]: round(float(probs[i].item()), 4) for i in range(len(label_map))
        },
    }


class EmotionInferenceEngine:
    """Loads fixed PyTorch checkpoints and runs per-modality inference with confidences."""

    def __init__(self, models_dir: Path):
        self.models_dir = models_dir
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("EmotionInferenceEngine using device: %s", self.device)
        self._load_models()

    def _load_models(self) -> None:
        text_path = self.models_dir / "text_model"
        if not text_path.exists():
            raise FileNotFoundError(
                f"Text model not found at {text_path}. Set MODELS_DIR to your weights folder."
            )

        self.tokenizer = AutoTokenizer.from_pretrained(str(text_path))
        self.text_model = AutoModelForSequenceClassification.from_pretrained(str(text_path))
        self.text_model.to(self.device)
        self.text_model.eval()

        video_weights = self.models_dir / "video_model" / "best_fer_model.pth"
        if not video_weights.exists():
            raise FileNotFoundError(f"Video model weights not found at {video_weights}")

        self.video_model = models.efficientnet_b0(weights=None)
        self.video_model.classifier[1] = nn.Linear(
            self.video_model.classifier[1].in_features, len(IMAGE_LABELS)
        )
        self.video_model.load_state_dict(torch.load(video_weights, map_location=self.device))
        self.video_model.to(self.device)
        self.video_model.eval()

        audio_weights = self.models_dir / "audio_model" / "audio_model.pth"
        label_map_path = self.models_dir / "audio_model" / "audio_label_map.json"
        if not audio_weights.exists() or not label_map_path.exists():
            raise FileNotFoundError(
                f"Audio model not found under {self.models_dir / 'audio_model'}"
            )

        with open(label_map_path, encoding="utf-8") as handle:
            raw_map = json.load(handle)

        self.audio_label_map = {int(k): v for k, v in raw_map.items()}
        self.audio_model = AudioCNN(num_classes=len(self.audio_label_map))
        self.audio_model.load_state_dict(torch.load(audio_weights, map_location=self.device))
        self.audio_model.to(self.device)
        self.audio_model.eval()

    def predict_text(self, text: str) -> dict[str, Any] | None:
        cleaned = (text or "").strip()
        if not cleaned:
            return None

        try:
            inputs = self.tokenizer(
                cleaned,
                return_tensors="pt",
                truncation=True,
                padding=True,
                max_length=128,
            )
            inputs = {key: value.to(self.device) for key, value in inputs.items()}
            with torch.no_grad():
                outputs = self.text_model(**inputs)
                probs = F.softmax(outputs.logits, dim=1)[0]
            return _prediction_from_probs(probs, TEXT_LABELS)
        except Exception:
            logger.exception("Text inference failed")
            return None

    def predict_image_bytes(self, image_bytes: bytes) -> dict[str, Any] | None:
        if not image_bytes:
            return None

        try:
            np_buffer = np.frombuffer(image_bytes, dtype=np.uint8)
            img = cv2.imdecode(np_buffer, cv2.IMREAD_COLOR)
            if img is None:
                logger.warning("Image bytes could not be decoded")
                return None

            img = cv2.resize(img, (224, 224))
            img = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            stacked = np.stack([img] * 3, axis=0) / 255.0
            tensor = torch.tensor(stacked, dtype=torch.float32).unsqueeze(0).to(self.device)

            with torch.no_grad():
                logits = self.video_model(tensor)
                probs = F.softmax(logits, dim=1)[0]

            return _prediction_from_probs(probs, IMAGE_LABELS)
        except Exception:
            logger.exception("Image inference failed")
            return None

    def predict_audio_bytes(self, audio_bytes: bytes) -> dict[str, Any] | None:
        if not audio_bytes:
            return None

        try:
            y, sr = librosa.load(io.BytesIO(audio_bytes), sr=22050, mono=True)
            if y.size == 0:
                logger.warning("Audio clip is empty after decode")
                return None

            mel = librosa.feature.melspectrogram(y=y, sr=sr, n_mels=128)
            mel_db = librosa.power_to_db(mel, ref=np.max)

            if mel_db.shape[1] < 128:
                mel_db = np.pad(mel_db, ((0, 0), (0, 128 - mel_db.shape[1])))
            else:
                mel_db = mel_db[:, :128]

            mel_db = np.expand_dims(mel_db, axis=0)
            mel_db = np.expand_dims(mel_db, axis=0)
            tensor = torch.tensor(mel_db, dtype=torch.float32).to(self.device)

            with torch.no_grad():
                logits = self.audio_model(tensor)
                probs = F.softmax(logits, dim=1)[0]

            return _prediction_from_probs(probs, self.audio_label_map)
        except Exception:
            logger.exception("Audio inference failed")
            return None

    def predict_payload(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Run only the modalities present in the payload; omit failures silently."""
        result: dict[str, Any] = {}

        text = payload.get("text")
        if isinstance(text, str) and text.strip():
            prediction = self.predict_text(text)
            if prediction:
                result["text"] = prediction

        image_blob = payload.get("image") or payload.get("image_b64")
        if isinstance(image_blob, str) and image_blob.strip():
            try:
                image_bytes = base64.b64decode(image_blob, validate=False)
            except Exception:
                logger.warning("Invalid base64 image payload")
                image_bytes = b""
            prediction = self.predict_image_bytes(image_bytes)
            if prediction:
                result["image"] = prediction

        audio_blob = payload.get("audio") or payload.get("audio_b64")
        if isinstance(audio_blob, str) and audio_blob.strip():
            try:
                audio_bytes = base64.b64decode(audio_blob, validate=False)
            except Exception:
                logger.warning("Invalid base64 audio payload")
                audio_bytes = b""
            prediction = self.predict_audio_bytes(audio_bytes)
            if prediction:
                result["audio"] = prediction

        return result


def resolve_models_dir(explicit_dir: str | None = None) -> Path:
    if explicit_dir:
        return Path(explicit_dir).expanduser().resolve()

    env_dir = os.environ.get("MODELS_DIR")
    if env_dir:
        return Path(env_dir).expanduser().resolve()

    # Default: repo-root/models when running from ml-service/
    return (Path(__file__).resolve().parents[2] / "models").resolve()
