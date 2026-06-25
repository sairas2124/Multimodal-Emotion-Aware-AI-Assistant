import streamlit as st
import cv2
import numpy as np
import torch
import torch.nn as nn
from torchvision import models
from streamlit_webrtc import webrtc_streamer, VideoTransformerBase

# =========================
# LOAD MODEL (VIDEO ONLY)
# =========================
device = "cuda" if torch.cuda.is_available() else "cpu"

model = models.efficientnet_b0(weights=None)
model.classifier[1] = nn.Linear(model.classifier[1].in_features, 7)
model.load_state_dict(torch.load("models/video_model/best_fer_model.pth", map_location=device))
model.to(device)
model.eval()

emotion_map = {
    0: "Angry",
    1: "Disgust",
    2: "Fear",
    3: "Happy",
    4: "Sad",
    5: "Surprise",
    6: "Neutral"
}

# =========================
# FACE DETECTOR
# =========================
face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
)

# =========================
# WEBCAM PROCESSOR
# =========================
class EmotionDetector(VideoTransformerBase):

    def transform(self, frame):
        img = frame.to_ndarray(format="bgr24")

        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

        faces = face_cascade.detectMultiScale(gray, 1.3, 5)

        for (x, y, w, h) in faces:
            face = gray[y:y+h, x:x+w]
            face = cv2.resize(face, (224, 224))

            face = np.stack([face]*3, axis=0) / 255.0
            tensor = torch.tensor(face, dtype=torch.float32).unsqueeze(0).to(device)

            with torch.no_grad():
                output = model(tensor)
                pred = torch.argmax(output, dim=1).item()

            emotion = emotion_map[pred]

            # draw box + text
            cv2.rectangle(img, (x, y), (x+w, y+h), (0,255,0), 2)
            cv2.putText(img, emotion, (x, y-10),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0,255,0), 2)

        return img

# =========================
# STREAMLIT UI
# =========================
st.title("📷 Live Emotion Detection")

webrtc_streamer(
    key="emotion",
    video_transformer_factory=EmotionDetector
)