# =========================
# IMPORTS
# =========================
import torch
import torch.nn as nn
import torch.nn.functional as F
import numpy as np
import cv2
import librosa
import json

from transformers import AutoTokenizer, AutoModelForSequenceClassification
from torchvision import models

# =========================
# DEVICE
# =========================
device = "cuda" if torch.cuda.is_available() else "cpu"
print("Using device:", device)

# =========================
# 🔤 TEXT MODEL
# =========================
text_path = "models/text_model"

tokenizer = AutoTokenizer.from_pretrained(text_path)
text_model = AutoModelForSequenceClassification.from_pretrained(text_path).to(device)

text_labels = {0: "NEGATIVE", 1: "NEUTRAL", 2: "POSITIVE"}

def predict_text(text):
    inputs = tokenizer(text, return_tensors="pt", truncation=True, padding=True).to(device)

    with torch.no_grad():
        outputs = text_model(**inputs)
        probs = F.softmax(outputs.logits, dim=1)

    pred = torch.argmax(probs).item()
    return text_labels[pred]

# =========================
# 🎥 VIDEO MODEL (EfficientNet)
# =========================
video_model = models.efficientnet_b0(weights=None)
video_model.classifier[1] = nn.Linear(video_model.classifier[1].in_features, 7)
video_model = video_model.to(device)

video_model.load_state_dict(
    torch.load("models/video_model/best_fer_model.pth", map_location=device)
)

video_model.eval()

emotion_map = {
    0: "Angry",
    1: "Disgust",
    2: "Fear",
    3: "Happy",
    4: "Sad",
    5: "Surprise",
    6: "Neutral"
}

def predict_video(image_path):
    img = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)

    if img is None:
        raise ValueError("Image not found. Check path.")

    img = cv2.resize(img, (224, 224))
    img = np.stack([img]*3, axis=0) / 255.0

    tensor = torch.tensor(img, dtype=torch.float32).unsqueeze(0).to(device)

    with torch.no_grad():
        output = video_model(tensor)
        pred = torch.argmax(output, dim=1).item()

    return emotion_map[pred]
# =========================
# AUDIO MODEL
# =========================
class AudioCNN(nn.Module):
    def __init__(self, num_classes=4):
        super().__init__()

        self.conv = nn.Sequential(
            nn.Conv2d(1, 32, 3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(),
            nn.MaxPool2d(2),

            nn.Conv2d(32, 64, 3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(),
            nn.MaxPool2d(2),

            nn.Conv2d(64, 128, 3, padding=1),
            nn.BatchNorm2d(128),
            nn.ReLU(),
            nn.MaxPool2d(2)
        )

        self.fc = nn.Sequential(
            nn.Flatten(),
            nn.Linear(128 * 16 * 16, 256),
            nn.ReLU(),
            nn.Dropout(0.4),
            nn.Linear(256, num_classes)
        )

    def forward(self, x):
        x = self.conv(x)
        x = self.fc(x)
        return x


audio_model = AudioCNN().to(device)
audio_model.load_state_dict(
    torch.load("models/audio_model/audio_model.pth", map_location=device)
)
audio_model.eval()

with open("models/audio_model/audio_label_map.json", "r") as f:
    label_map = json.load(f)

def extract_audio(file_path, max_len=128):
    y, sr = librosa.load(file_path, sr=22050, mono=True)

    mel = librosa.feature.melspectrogram(
        y=y,
        sr=sr,
        n_mels=128
    )
    mel_db = librosa.power_to_db(mel, ref=np.max)

    # force exact width = 128
    if mel_db.shape[1] < max_len:
        pad_width = max_len - mel_db.shape[1]
        mel_db = np.pad(mel_db, ((0, 0), (0, pad_width)), mode="constant")
    else:
        mel_db = mel_db[:, :max_len]

    # shape: (1, 1, 128, 128)
    mel_db = np.expand_dims(mel_db, axis=0)
    mel_db = np.expand_dims(mel_db, axis=0)

    tensor = torch.tensor(mel_db, dtype=torch.float32)
    return tensor

def predict_audio(file_path):
    x = extract_audio(file_path, max_len=128).to(device)
    print("Audio tensor shape before model:", x.shape)

    with torch.no_grad():
        out = audio_model(x)
        pred = torch.argmax(out, dim=1).item()

    return label_map[str(pred)]

# =========================
# 🔥 FINAL TEST
# =========================
if __name__ == "__main__":

    print("\n🔤 TEXT TEST")
    print(predict_text("I like it but it need to be still change it "))

    print("\n🎥 VIDEO TEST")
    print(predict_video("img.jpg"))

    print("\n🎧 AUDIO TEST")
    print(predict_audio("audio.wav"))