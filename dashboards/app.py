import streamlit as st
import requests
from streamlit_webrtc import webrtc_streamer, VideoTransformerBase
from audio_recorder_streamlit import audio_recorder
import cv2
import tempfile
import pandas as pd

API_URL = "http://127.0.0.1:8000/analyze"

st.set_page_config(page_title="Mental Health AI", layout="centered")

# =========================
# STYLE
# =========================
st.markdown("""
<style>
.chat-user {
    background: #4f46e5;
    padding: 10px;
    border-radius: 10px;
    margin: 8px 0;
    color: white;
    text-align: right;
}
.chat-ai {
    background: #1e293b;
    padding: 10px;
    border-radius: 10px;
    margin: 8px 0;
    color: white;
    text-align: left;
}
.big-title {
    text-align: center;
    font-size: 28px;
}
</style>
""", unsafe_allow_html=True)

# =========================
# SESSION MEMORY
# =========================
if "chat" not in st.session_state:
    st.session_state.chat = []

if "emotion_history" not in st.session_state:
    st.session_state.emotion_history = []

if "history" not in st.session_state:
    st.session_state.history = []   # 🔥 important for backend

# =========================
# HEADER
# =========================
st.markdown("<div class='big-title'>💙 Emotion-Aware Mental Health Assistant</div>", unsafe_allow_html=True)
st.caption("Talk. Share. Express. I’ll understand your emotions.")

# =========================
# INPUT
# =========================
text = st.text_input("💬 How are you feeling today?")

# =========================
# IMAGE
# =========================
st.subheader("📷 Face Input")

uploaded_img = st.file_uploader("Upload image", type=["jpg","png"])

captured_image = None

class VideoCapture(VideoTransformerBase):
    def __init__(self):
        self.frame = None

    def transform(self, frame):
        img = frame.to_ndarray(format="bgr24")
        self.frame = img
        return img

ctx = webrtc_streamer(key="webcam", video_transformer_factory=VideoCapture)

if ctx.video_transformer:
    if st.button("📸 Capture Face"):
        captured_image = ctx.video_transformer.frame
        if captured_image is not None:
            st.image(captured_image, channels="BGR")

# =========================
# AUDIO
# =========================
st.subheader("🎧 Voice Input")

uploaded_audio = st.file_uploader("Upload audio", type=["wav"])

audio_bytes = audio_recorder()

# =========================
# CHAT DISPLAY
# =========================
for msg in st.session_state.chat:
    if msg["role"] == "user":
        st.markdown(f"<div class='chat-user'>{msg['text']}</div>", unsafe_allow_html=True)
    else:
        st.markdown(f"<div class='chat-ai'>{msg['text']}</div>", unsafe_allow_html=True)

# =========================
# SEND BUTTON
# =========================
if st.button("✨ Analyze & Respond"):

    if not text.strip():
        st.warning("Please enter your feelings")
        st.stop()

    # Save user message
    st.session_state.chat.append({"role": "user", "text": text})

    try:
        with st.spinner("Understanding you..."):

            # -------------------------
            # IMAGE
            # -------------------------
            if captured_image is not None:
                temp_img = tempfile.NamedTemporaryFile(delete=False, suffix=".jpg")
                cv2.imwrite(temp_img.name, captured_image)

                with open(temp_img.name, "rb") as f:
                    image_data = f.read()

                image_file = ("cam.jpg", image_data, "image/jpeg")

            elif uploaded_img:
                uploaded_img.seek(0)
                image_file = (uploaded_img.name, uploaded_img.read(), uploaded_img.type)

            else:
                st.error("Please provide face input")
                st.stop()

            # -------------------------
            # AUDIO
            # -------------------------
            if audio_bytes:
                temp_audio = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
                temp_audio.write(audio_bytes)

                with open(temp_audio.name, "rb") as f:
                    audio_data = f.read()

                audio_file = ("rec.wav", audio_data, "audio/wav")

            elif uploaded_audio:
                uploaded_audio.seek(0)
                audio_file = (uploaded_audio.name, uploaded_audio.read(), uploaded_audio.type)

            else:
                st.error("Please provide voice input")
                st.stop()

            # -------------------------
            # 🔥 SEND HISTORY TO BACKEND
            # -------------------------
            history_data = str(st.session_state.history[-5:])  # last 5 messages

            # -------------------------
            # API CALL
            # -------------------------
            res = requests.post(
                API_URL,
                files={"image": image_file, "audio": audio_file},
                data={
                    "text": text,
                    "history": history_data   # 🔥 important
                }
            )

            result = res.json()

            # -------------------------
            # RESPONSE
            # -------------------------
            if result.get("success"):

                emotion = result["final_emotion"]
                reply = result["chatbot_response"]

                # Save emotion history
                st.session_state.emotion_history.append(emotion)

                # 🔥 Save chatbot memory
                st.session_state.history.append({
                    "text": text,
                    "emotion": emotion
                })

                bot_message = f"""
🧠 Emotion: **{emotion}**

💬 {reply}
"""

            else:
                bot_message = f"⚠️ {result.get('error')}"

            st.session_state.chat.append({
                "role": "assistant",
                "text": bot_message
            })

    except Exception as e:
        st.session_state.chat.append({
            "role": "assistant",
            "text": f"⚠️ Error: {str(e)}"
        })

    st.rerun()

# =========================
# MOOD TRACKING
# =========================
if st.session_state.emotion_history:

    st.markdown("---")
    st.subheader("📊 Your Emotion Trend")

    df = pd.DataFrame(st.session_state.emotion_history, columns=["Emotion"])

    st.line_chart(df)