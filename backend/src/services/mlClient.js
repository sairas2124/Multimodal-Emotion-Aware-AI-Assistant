import { config } from "../config.js";

export class MlServiceError extends Error {
  constructor(message, { status, cause } = {}) {
    super(message);
    this.name = "MlServiceError";
    this.status = status;
    this.cause = cause;
  }
}

export async function checkMlHealth() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);

  try {
    const response = await fetch(`${config.mlServiceUrl}/ping`, {
      signal: controller.signal,
    });
    const body = await response.text();
    return {
      ok: response.ok,
      status: response.status,
      body: body.trim(),
    };
  } catch (error) {
    return {
      ok: false,
      status: null,
      error: error.message,
    };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Call TorchServe with optional text / image / audio.
 * Binary fields are base64-encoded for the TorchServe JSON API.
 */
export async function predictEmotions({ text, imageBuffer, audioBuffer }) {
  const payload = {};

  if (text?.trim()) {
    payload.text = text.trim();
  }
  if (imageBuffer?.length) {
    payload.image_b64 = imageBuffer.toString("base64");
  }
  if (audioBuffer?.length) {
    payload.audio_b64 = audioBuffer.toString("base64");
  }

  if (Object.keys(payload).length === 0) {
    return { modalities: {}, mlAvailable: false, mlError: "No inputs to analyze." };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.mlRequestTimeoutMs);

  try {
    const response = await fetch(`${config.mlServiceUrl}${config.mlPredictPath}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const raw = await response.text();
    let data;

    try {
      data = raw ? JSON.parse(raw) : {};
    } catch {
      throw new MlServiceError("ML service returned non-JSON response.", {
        status: response.status,
      });
    }

    if (!response.ok) {
      throw new MlServiceError(data?.error || "ML service request failed.", {
        status: response.status,
      });
    }

    // TorchServe may wrap the handler output in an array.
    const modalities = Array.isArray(data) ? data[0] ?? {} : data;

    return {
      modalities,
      mlAvailable: true,
      mlError: null,
    };
  } catch (error) {
    if (error instanceof MlServiceError) {
      return {
        modalities: {},
        mlAvailable: false,
        mlError: error.message,
      };
    }

    const message =
      error.name === "AbortError"
        ? "ML service timed out."
        : `ML service unreachable: ${error.message}`;

    return {
      modalities: {},
      mlAvailable: false,
      mlError: message,
    };
  } finally {
    clearTimeout(timeout);
  }
}
