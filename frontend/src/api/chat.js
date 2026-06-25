const API_URL = (import.meta.env.VITE_API_URL || "http://127.0.0.1:3001").replace(/\/$/, "");

export const DEFAULT_DISCLAIMER =
  "This assistant offers wellbeing support only. It is not a substitute for professional mental-health care.";

export async function fetchHealth() {
  const response = await fetch(`${API_URL}/api/health`);
  if (!response.ok) {
    throw new Error("Backend is unavailable.");
  }
  return response.json();
}

function appendFormFields(formData, { text, sessionId, imageBlob, audioBlob }) {
  formData.append("text", text);
  if (sessionId) formData.append("sessionId", sessionId);
  if (imageBlob) formData.append("image", imageBlob, imageBlob.name || "capture.jpg");
  if (audioBlob) formData.append("audio", audioBlob, audioBlob.name || "recording.webm");
}

function parseSseEvents(chunk, carry = "") {
  const buffer = carry + chunk;
  const events = [];
  const parts = buffer.split("\n\n");
  const remainder = parts.pop() ?? "";

  for (const part of parts) {
    if (!part.trim()) continue;

    let eventName = "message";
    let data = "";

    for (const line of part.split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        data += line.slice(5).trim();
      }
    }

    if (data) {
      try {
        events.push({ event: eventName, data: JSON.parse(data) });
      } catch {
        events.push({ event: eventName, data });
      }
    }
  }

  return { events, remainder };
}

/**
 * Stream assistant reply via SSE from POST /api/chat?stream=1
 */
export async function streamChat(
  { text, sessionId, imageBlob, audioBlob },
  { onMetadata, onToken, onError, onDone, signal },
) {
  const formData = new FormData();
  appendFormFields(formData, { text, sessionId, imageBlob, audioBlob });

  const response = await fetch(`${API_URL}/api/chat?stream=1`, {
    method: "POST",
    body: formData,
    signal,
  });

  const contentType = response.headers.get("content-type") || "";

  if (!response.ok) {
    if (contentType.includes("application/json")) {
      const body = await response.json();
      throw new Error(body.error || "Chat request failed.");
    }
    throw new Error("Chat request failed.");
  }

  if (!contentType.includes("text/event-stream")) {
    const body = await response.json();
    if (body.reply) {
      onMetadata?.({
        sessionId: body.sessionId,
        disclaimer: body.disclaimer,
        modalities: body.modalities,
        fusion: body.fusion,
        warnings: body.warnings,
        crisis: body.crisis,
        mlAvailable: body.mlAvailable,
        mlError: body.mlError,
      });
      onToken?.(body.reply);
      onDone?.();
      return body;
    }
    throw new Error(body.error || "Unexpected response from server.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let remainder = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const { events, remainder: nextRemainder } = parseSseEvents(decoder.decode(value, { stream: true }), remainder);
    remainder = nextRemainder;

    for (const { event, data } of events) {
      if (event === "metadata") onMetadata?.(data);
      else if (event === "token") onToken?.(data.text ?? "");
      else if (event === "error") onError?.(data.error || "Stream error.");
      else if (event === "done") onDone?.();
    }
  }

  onDone?.();
}
