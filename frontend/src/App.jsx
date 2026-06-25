import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_DISCLAIMER, fetchHealth, streamChat } from "./api/chat.js";
import EmotionChips from "./components/EmotionChips.jsx";
import WebcamModal from "./components/WebcamModal.jsx";
import { useMediaCapture, useWebcamCapture } from "./hooks/useMediaCapture.js";
import "./App.css";

const SESSION_KEY = "emotion-assistant-session-id";

const WELCOME =
  "Hi — I'm here to listen. Share whatever's on your mind; text is enough. You can optionally add a quick photo or voice note if you'd like.";

function createMessage(role, content, meta = {}) {
  return { id: crypto.randomUUID(), role, content, meta };
}

function App() {
  const [messages, setMessages] = useState([createMessage("assistant", WELCOME)]);
  const [text, setText] = useState("");
  const [sessionId, setSessionId] = useState(() => sessionStorage.getItem(SESSION_KEY) || "");
  const [disclaimer, setDisclaimer] = useState(DEFAULT_DISCLAIMER);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [backendOnline, setBackendOnline] = useState(true);

  const messagesEndRef = useRef(null);
  const abortRef = useRef(null);

  const {
    imageBlob,
    setImageBlob,
    clearImage,
    audioBlob,
    clearAudio,
    isRecording,
    recordingSeconds,
    startRecording,
    stopRecording,
  } = useMediaCapture();

  const webcam = useWebcamCapture();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading, statusMessage]);

  useEffect(() => {
    fetchHealth()
      .then((data) => {
        if (data.disclaimer) setDisclaimer(data.disclaimer);
        setBackendOnline(true);
      })
      .catch(() => setBackendOnline(false));
  }, []);

  const handleNewChat = useCallback(() => {
    abortRef.current?.abort();
    sessionStorage.removeItem(SESSION_KEY);
    setSessionId("");
    setMessages([createMessage("assistant", WELCOME)]);
    setText("");
    clearImage();
    clearAudio();
    setStatusMessage("");
    setIsLoading(false);
  }, [clearImage, clearAudio]);

  const handleOpenWebcam = async () => {
    await webcam.open();
  };

  const handleCaptureWebcam = async () => {
    const blob = await webcam.capture();
    if (blob) {
      setImageBlob(blob);
      webcam.close();
    }
  };

  const handleToggleRecording = async () => {
    if (isRecording) {
      stopRecording();
      return;
    }

    try {
      clearAudio();
      await startRecording();
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        createMessage("assistant", error.message || "Could not access microphone."),
      ]);
    }
  };

  const handleSendMessage = async () => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    const userMessage = createMessage("user", trimmed);
    setMessages((prev) => [...prev, userMessage]);
    setText("");
    setIsLoading(true);
    setStatusMessage("Reading your message…");

    const assistantId = crypto.randomUUID();
    setMessages((prev) => [...prev, { id: assistantId, role: "assistant", content: "", meta: {} }]);

    const controller = new AbortController();
    abortRef.current = controller;

    let metadata = {};

    try {
      await streamChat(
        {
          text: trimmed,
          sessionId: sessionId || undefined,
          imageBlob,
          audioBlob,
        },
        {
          signal: controller.signal,
          onMetadata: (data) => {
            metadata = data;
            if (data.sessionId) {
              setSessionId(data.sessionId);
              sessionStorage.setItem(SESSION_KEY, data.sessionId);
            }
            setStatusMessage("Composing a reply…");
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantId
                  ? {
                      ...message,
                      meta: {
                        modalities: data.modalities,
                        fusion: data.fusion,
                        warnings: data.warnings,
                        crisis: data.crisis,
                        mlAvailable: data.mlAvailable,
                        mlError: data.mlError,
                      },
                    }
                  : message,
              ),
            );
          },
          onToken: (token) => {
            setStatusMessage("");
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + token }
                  : message,
              ),
            );
          },
          onError: (errorMessage) => {
            setMessages((prev) =>
              prev.map((message) =>
                message.id === assistantId
                  ? {
                      ...message,
                      content:
                        message.content ||
                        errorMessage ||
                        "I couldn't generate a reply right now. Please try again in a moment.",
                    }
                  : message,
              ),
            );
          },
          onDone: () => {
            setMessages((prev) =>
              prev.map((message) => {
                if (message.id !== assistantId) return message;
                if (message.content.trim()) return message;
                return {
                  ...message,
                  content: metadata.fusion?.uncertain
                    ? "I'm not totally sure how you're feeling right now — want to tell me a bit more?"
                    : "I'm here with you. Want to share a little more about what's on your mind?",
                };
              }),
            );
          },
        },
      );

      clearImage();
      clearAudio();
    } catch (error) {
      if (error.name === "AbortError") return;

      setMessages((prev) => {
        const withoutEmpty = prev.filter((message) => message.id !== assistantId || message.content);
        return [
          ...withoutEmpty.filter((message) => message.id !== assistantId),
          createMessage(
            "assistant",
            error.message || "Something went wrong. Check that the backend is running.",
          ),
        ];
      });
    } finally {
      setIsLoading(false);
      setStatusMessage("");
      abortRef.current = null;
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="brand-box">
            <h1 className="brand-title">Emotion Assistant</h1>
            <p className="brand-subtitle">A calm space to be heard</p>
          </div>

          <button className="new-chat-btn" onClick={handleNewChat} type="button">
            <span className="plus-icon">＋</span>
            New chat
          </button>
        </div>

        <p className="sidebar-disclaimer">{disclaimer}</p>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div>
            <h2 className="page-title">Chat</h2>
            <p className="page-subtitle">
              Text is all you need — photo and voice are optional
            </p>
          </div>
          {!backendOnline && (
            <span className="status-badge status-badge-warn">Backend offline</span>
          )}
        </header>

        <div className="disclaimer-bar" role="note">
          {disclaimer}
        </div>

        <div className="chat-scroll-area">
          <div className="chat-inner">
            {messages.map((message) => (
              <div key={message.id} className="message-block">
                <div
                  className={`message-row ${
                    message.role === "user" ? "message-row-user" : "message-row-ai"
                  }`}
                >
                  <div
                    className={`message-bubble ${
                      message.role === "user"
                        ? "message-bubble-user"
                        : "message-bubble-ai"
                    }${message.meta?.crisis ? " message-bubble-crisis" : ""}`}
                  >
                    {message.content ||
                      (isLoading && message.role === "assistant" ? "…" : "")}
                  </div>
                </div>

                {message.role === "assistant" && message.meta?.fusion && (
                  <EmotionChips
                    modalities={message.meta.modalities}
                    fusion={message.meta.fusion}
                    warnings={message.meta.warnings}
                  />
                )}

                {message.role === "assistant" && message.meta?.mlError && (
                  <p className="ml-notice">Emotion models unavailable — reply based on text only.</p>
                )}
              </div>
            ))}

            {isLoading && statusMessage && (
              <div className="status-line" aria-live="polite">
                <span className="typing-dot" />
                {statusMessage}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        <div className="input-panel">
          <div className="input-top-row">
            <button
              className={`tool-btn${imageBlob ? " tool-btn-active" : ""}`}
              type="button"
              onClick={handleOpenWebcam}
              disabled={isLoading}
            >
              📸 Webcam
            </button>

            <button
              className={`tool-btn${isRecording ? " tool-btn-recording" : audioBlob ? " tool-btn-active" : ""}`}
              type="button"
              onClick={handleToggleRecording}
              disabled={isLoading}
            >
              {isRecording ? `⏹ Stop (${recordingSeconds}s)` : "🎙️ Record voice"}
            </button>

            {imageBlob && (
              <button className="tool-btn tool-btn-ghost" type="button" onClick={clearImage}>
                Remove photo
              </button>
            )}
            {audioBlob && !isRecording && (
              <button className="tool-btn tool-btn-ghost" type="button" onClick={clearAudio}>
                Remove audio
              </button>
            )}
          </div>

          <div className="selected-files-row">
            <span className={`file-chip${imageBlob ? " file-chip-active" : ""}`}>
              {imageBlob ? "Photo attached" : "No photo"}
            </span>
            <span className={`file-chip${audioBlob ? " file-chip-active" : ""}`}>
              {audioBlob ? "Voice note attached" : "No voice note"}
            </span>
          </div>

          <div className="input-bottom-row">
            <textarea
              className="chat-input"
              placeholder="How are you feeling today?"
              value={text}
              rows={1}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !isLoading) {
                  event.preventDefault();
                  handleSendMessage();
                }
              }}
              disabled={isLoading}
            />

            <button
              className="send-btn"
              type="button"
              onClick={handleSendMessage}
              disabled={isLoading || !text.trim()}
              aria-label="Send message"
            >
              ➤
            </button>
          </div>
        </div>
      </main>

      {webcam.isOpen && (
        <WebcamModal
          videoRef={webcam.videoRef}
          error={webcam.error}
          onClose={webcam.close}
          onCapture={handleCaptureWebcam}
        />
      )}
    </div>
  );
}

export default App;
