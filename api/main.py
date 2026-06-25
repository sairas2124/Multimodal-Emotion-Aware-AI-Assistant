
import os
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

# =========================
# IMPORTS
# =========================
from fastapi import FastAPI, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path
import uuid
import json
import random
import logging

import cv2
import librosa
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F

from transformers import AutoTokenizer, AutoModelForSequenceClassification
from torchvision import models
from collections import Counter
from sentence_transformers import SentenceTransformer, util

logging.getLogger("transformers").setLevel(logging.ERROR)

# =========================
# INIT
# =========================
app = FastAPI(title="Emotion AI Assistant")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = BASE_DIR / "models"
TEMP_DIR = BASE_DIR / "temp"

TEMP_DIR.mkdir(exist_ok=True)

device = "cuda" if torch.cuda.is_available() else "cpu"
print("Using device:", device)

# =========================
# TEXT MODEL
# =========================
tokenizer = AutoTokenizer.from_pretrained(str(MODELS_DIR / "text_model"))
text_model = AutoModelForSequenceClassification.from_pretrained(
    str(MODELS_DIR / "text_model")
).to(device)
text_model.eval()

text_labels = {0: "NEGATIVE", 1: "NEUTRAL", 2: "POSITIVE"}

def predict_text(text):
    inputs = tokenizer(text, return_tensors="pt", truncation=True, padding=True).to(device)
    with torch.no_grad():
        outputs = text_model(**inputs)
        probs = F.softmax(outputs.logits, dim=1)
    return text_labels[torch.argmax(probs).item()]

# =========================
# VIDEO MODEL
# =========================
video_model = models.efficientnet_b0(weights=None)
video_model.classifier[1] = nn.Linear(video_model.classifier[1].in_features, 7)

video_model.load_state_dict(
    torch.load(MODELS_DIR / "video_model" / "best_fer_model.pth", map_location=device)
)

video_model.to(device)
video_model.eval()

video_map = {
    0: "Angry", 1: "Disgust", 2: "Fear",
    3: "Happy", 4: "Sad", 5: "Surprise", 6: "Neutral"
}

def predict_video(path):
    img = cv2.imread(str(path))
    if img is None:
        raise ValueError("Image not readable")

    img = cv2.resize(img, (224, 224))
    img = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    img = np.stack([img]*3, axis=0) / 255.0

    tensor = torch.tensor(img, dtype=torch.float32).unsqueeze(0).to(device)

    with torch.no_grad():
        out = video_model(tensor)
        pred = torch.argmax(out, dim=1).item()

    return video_map[pred]

# =========================
# AUDIO MODEL
# =========================
class AudioCNN(nn.Module):
    def __init__(self):
        super().__init__()

        self.conv = nn.Sequential(
            nn.Conv2d(1,32,3,padding=1), nn.BatchNorm2d(32), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32,64,3,padding=1), nn.BatchNorm2d(64), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(64,128,3,padding=1), nn.BatchNorm2d(128), nn.ReLU(), nn.MaxPool2d(2)
        )

        self.fc = nn.Sequential(
            nn.Flatten(),
            nn.Linear(128*16*16,256),
            nn.ReLU(),
            nn.Dropout(0.4),
            nn.Linear(256,4)
        )

    def forward(self,x):
        return self.fc(self.conv(x))

audio_model = AudioCNN().to(device)
audio_model.load_state_dict(
    torch.load(MODELS_DIR / "audio_model" / "audio_model.pth", map_location=device)
)
audio_model.eval()

with open(MODELS_DIR / "audio_model" / "audio_label_map.json") as f:
    label_map = json.load(f)

def extract_audio(path):
    y, sr = librosa.load(path, sr=22050)
    mel = librosa.feature.melspectrogram(y=y, sr=sr, n_mels=128)
    mel = librosa.power_to_db(mel)

    if mel.shape[1] < 128:
        mel = np.pad(mel, ((0,0),(0,128-mel.shape[1])))
    else:
        mel = mel[:, :128]

    mel = np.expand_dims(mel, axis=0)
    mel = np.expand_dims(mel, axis=0)

    return torch.tensor(mel, dtype=torch.float32)

def predict_audio(path):
    x = extract_audio(path).to(device)
    with torch.no_grad():
        out = audio_model(x)
        pred = torch.argmax(out, dim=1).item()
    return label_map[str(pred)]

# =========================
# FUSION
# =========================
def fuse(t,v,a):
    mapping = {
        "POSITIVE":"happy","NEGATIVE":"sad","NEUTRAL":"neutral",
        "Happy":"happy","Sad":"sad","Angry":"angry","Neutral":"neutral",
        "Fear":"anxious","Surprise":"surprised","Disgust":"uncomfortable"
    }

    preds = [
        mapping.get(t,t.lower()),
        mapping.get(v,v.lower()),
        mapping.get(a,a.lower())
    ]
    return Counter(preds).most_common(1)[0][0]

# =========================
# CHATBOT DATA (AUTO-FIX)
# =========================
chat_df = pd.read_csv(BASE_DIR / "data" / "chatbot_response.csv")

# normalize columns
chat_df.columns = [str(c).strip().lower() for c in chat_df.columns]

if "prompt" in chat_df.columns and "response" in chat_df.columns:
    p_col, r_col = "prompt", "response"
elif "question" in chat_df.columns and "answer" in chat_df.columns:
    p_col, r_col = "question", "answer"
else:
    p_col, r_col = chat_df.columns[0], chat_df.columns[1]

chat_df = chat_df[[p_col, r_col]].dropna()

prompts = chat_df[p_col].astype(str).tolist()
responses = chat_df[r_col].astype(str).tolist()

print("Chatbot loaded:", len(prompts))

sentence_model = SentenceTransformer("paraphrase-MiniLM-L3-v2")
prompt_embeddings = sentence_model.encode(prompts, convert_to_tensor=True)

# =========================
# CHATBOT
# =========================
def generate_response(user_text, emotion):

    user_emb = sentence_model.encode(user_text, convert_to_tensor=True)
    scores = util.cos_sim(user_emb, prompt_embeddings)

    idx = int(scores.argmax())

    similar_idxs = (scores[0] > 0.6).nonzero(as_tuple=True)[0].tolist()

    if similar_idxs:
        reply = random.choice([responses[i] for i in similar_idxs])
    else:
        reply = responses[idx]

    tone = {
        "happy": ["😊 ", "✨ "],
        "sad": ["💙 ", "🤍 "],
        "angry": ["😠 "],
        "neutral": ["🙂 "],
        "anxious": ["😰 "],
        "surprised": ["😮 "],
        "uncomfortable": ["🤍 "],
    }

    return random.choice(tone.get(emotion, ["🙂 "])) + reply

# =========================
# API
# =========================
@app.post("/analyze")
async def analyze(
    text: str = Form(...),
    image: UploadFile = File(...),
    audio: UploadFile = File(...),
):
    try:
        img_path = TEMP_DIR / f"{uuid.uuid4().hex}.jpg"
        aud_path = TEMP_DIR / f"{uuid.uuid4().hex}.wav"

        with open(img_path, "wb") as f:
            f.write(await image.read())

        with open(aud_path, "wb") as f:
            f.write(await audio.read())

        text_p = predict_text(text)
        video_p = predict_video(img_path)
        audio_p = predict_audio(aud_path)

        final = fuse(text_p, video_p, audio_p)
        reply = generate_response(text, final)

        return {
            "success": True,
            "text": text_p,
            "video": video_p,
            "audio": audio_p,
            "final_emotion": final,
            "chatbot_response": reply
        }

    except Exception as e:
        return {"success": False, "error": str(e)}