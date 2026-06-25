# Multimodal Emotion-Aware AI Assistant

Detects emotion from text, face images, and voice clips, then responds in a supportive, mental-health-oriented tone.

## Architecture (rebuild)

| Tier | Stack | Role |
|------|--------|------|
| **Frontend** | React + Vite | Chat UI |
| **Backend** | Node + Express | Orchestration, fusion, LLM replies |
| **ML service** | TorchServe + PyTorch | Inference only — per-modality emotion + confidence |

The Node backend will call the ML service over HTTP. PyTorch models stay in Python; Node never loads them.

---

## Phase 1 — TorchServe ML service

### Model layout

Place your trained weights under `models/` (not committed to git):

```
models/
  text_model/                         # HuggingFace-style DistilBERT export
  video_model/best_fer_model.pth      # EfficientNet-B0 FER-2013
  audio_model/audio_model.pth
  audio_model/audio_label_map.json    # e.g. {"0": "neutral", "1": "calm", ...}
```

### Prerequisites

- Python 3.10+
- **Java 11+** (TorchServe's HTTP front-end runs on the JVM)
  - macOS: `brew install openjdk@17` then add it to your PATH
- Trained model weights in `models/` (see layout below)

### Setup

```bash
cd ml-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # optional — edit MODELS_DIR if needed
chmod +x scripts/*.sh
```

### Start

```bash
./scripts/start.sh
```

This builds `model-store/predict.mar`, then starts TorchServe on port **8080**.

### Stop

```bash
./scripts/stop.sh
```

### Health check

```bash
curl http://127.0.0.1:8080/ping
```

TorchServe uses `/ping` instead of `/health`. Expect: `Healthy`.

### Predict (text only)

```bash
curl -X POST http://127.0.0.1:8080/predictions/predict \
  -H "Content-Type: application/json" \
  -d '{"text": "I feel really anxious about tomorrow"}'
```

Example response:

```json
{
  "text": {
    "label": "NEGATIVE",
    "confidence": 0.9123,
    "probabilities": {
      "NEGATIVE": 0.9123,
      "NEUTRAL": 0.0612,
      "POSITIVE": 0.0265
    }
  }
}
```

### Predict (multimodal)

Send optional base64 fields; omitted or invalid modalities are skipped (no error):

```json
{
  "text": "I'm okay I guess",
  "image_b64": "<base64-encoded JPEG/PNG bytes>",
  "audio_b64": "<base64-encoded WAV/MP3 bytes>"
}
```

Field aliases `image` / `audio` also work.

---

## Phase 2 — Node.js backend (Express)

Orchestrates emotion analysis, confidence-weighted fusion, LLM replies, sessions, and crisis handling.

### Prerequisites

- Node.js 18+
- TorchServe ML service running (Phase 1)
- An LLM API key (OpenAI or Anthropic)

### Setup

```bash
cd backend
npm install
cp .env.example .env
# Edit .env — set LLM_PROVIDER and the matching API key
```

### Start

```bash
npm run dev
# or: npm start
```

Backend runs on **http://127.0.0.1:3001** by default.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Backend + ML + LLM config status |
| `POST` | `/api/analyze` | Emotion inference + fusion only |
| `POST` | `/api/chat` | Full pipeline: analyze → LLM reply |
| `POST` | `/api/chat?stream=1` | Same, but streams reply via SSE |
| `GET` | `/api/session/:id` | Conversation history for a session |

### Example — analyze (text only)

```bash
curl -X POST http://127.0.0.1:3001/api/analyze \
  -F "text=I feel really anxious about tomorrow"
```

### Example — chat (text only)

```bash
curl -X POST http://127.0.0.1:3001/api/chat \
  -F "text=Work has been overwhelming lately"
```

### Example — chat with optional media

```bash
curl -X POST http://127.0.0.1:3001/api/chat \
  -F "text=I'm okay I guess" \
  -F "image=@/path/to/photo.jpg" \
  -F "audio=@/path/to/voice.wav"
```

Pass `sessionId` in form fields to continue a multi-turn conversation.

### Running all tiers locally

Terminal 1 — ML service:

```bash
cd ml-service && source .venv/bin/activate && ./scripts/start.sh
```

Terminal 2 — Backend:

```bash
cd backend && npm run dev
```

Terminal 3 — Frontend:

```bash
cd frontend && npm run dev
```

## Phase 3 — React frontend (Vite)

Chat UI wired to the Node backend. Text-only works out of the box; webcam and mic are optional one-tap enhancements.

### Setup

```bash
cd frontend
npm install
cp .env.example .env   # optional — defaults to http://127.0.0.1:3001
```

### Start

```bash
npm run dev
```

Frontend runs on **http://localhost:5173** by default.

### What to check

- Persistent wellbeing disclaimer at the top of the chat panel
- Send a text-only message → streaming reply + subtle emotion chips (text + overall)
- Optional **Webcam** capture and **Record voice** attach media without blocking text-only use
- **New chat** clears session history on the server side (new `sessionId`)
- Crisis phrases (e.g. self-harm language) return vetted helpline resources instead of LLM chit-chat

---

### Safety

- A persistent disclaimer is shown in the UI and returned on health/chat/analyze responses.
- Crisis phrases bypass the LLM and return vetted helpline resources (`backend/src/services/crisis.js`).

---

## Legacy code

The original monolithic FastAPI app lives in `api/main.py`. Phase 1 replaces inference with `ml-service/` (TorchServe). Training notebooks under `notebooks/` are untouched.

---

**Disclaimer:** This project is for learning and wellbeing support. It is **not** a substitute for professional mental-health care.
