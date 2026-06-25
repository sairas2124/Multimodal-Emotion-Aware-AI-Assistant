import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";

export class LlmError extends Error {
  constructor(message, { cause } = {}) {
    super(message);
    this.name = "LlmError";
    this.cause = cause;
  }
}

// --- Local Ollama (free, no API key) ---
// Ollama exposes an OpenAI-compatible endpoint, so we reuse the OpenAI SDK
// and just point it at the local server.
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434/v1";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2";

function isOllama() {
  return config.llmProvider === "ollama";
}

const TONE_BY_EMOTION = {
  happy: "The user seems upbeat. Match their energy warmly without being over the top.",
  sad: "The user seems low or sad. Be gentle, validating, and unhurried.",
  angry: "The user seems frustrated or angry. Stay calm, acknowledge the feeling, avoid lecturing.",
  anxious: "The user seems anxious or worried. Offer grounding, reassurance, and practical next steps.",
  surprised: "The user seems surprised or unsettled. Help them process what happened.",
  uncomfortable: "The user seems distressed or uncomfortable. Be especially gentle and non-judgmental.",
  calm: "The user seems relatively calm. Keep a relaxed, supportive tone.",
  neutral: "The user seems neutral. Stay warm, curious, and conversational.",
};

function buildSystemPrompt({ emotion, uncertain, fusionReason }) {
  const tone = TONE_BY_EMOTION[emotion] || TONE_BY_EMOTION.neutral;

  const uncertaintyNote = uncertain
    ? "Emotion signals are mixed or low-confidence. Acknowledge you may not fully understand how they feel and invite them to share more — do not state their emotion as a fact."
    : `Detected emotional tone (approximate): ${emotion}. Use this to shape empathy, not to diagnose.`;

  return [
    "You are a warm, supportive wellbeing companion in a chat app.",
    "Be conversational, human, and caring — never clinical, robotic, or preachy.",
    "Keep replies concise (2–4 short paragraphs max unless the user needs more).",
    "Do not claim to be a therapist, doctor, or crisis counselor.",
    "Do not invent facts about the user's life beyond what they shared.",
    "If they ask for medical or legal advice, encourage speaking with a qualified professional.",
    uncertaintyNote,
    tone,
  ].join("\n");
}

function ensureLlmConfigured() {
  // Local Ollama needs no API key.
  if (config.llmProvider === "ollama") {
    return;
  }

  if (config.llmProvider === "anthropic") {
    if (!config.anthropicApiKey) {
      throw new LlmError("ANTHROPIC_API_KEY is not configured.");
    }
    return;
  }

  if (!config.openaiApiKey) {
    throw new LlmError("OPENAI_API_KEY is not configured.");
  }
}

// Returns an OpenAI-compatible client for either OpenAI or local Ollama.
function getOpenAiCompatibleClient() {
  if (isOllama()) {
    return new OpenAI({ baseURL: OLLAMA_BASE_URL, apiKey: "ollama" });
  }
  return new OpenAI({ apiKey: config.openaiApiKey });
}

function getOpenAiCompatibleModel() {
  return isOllama() ? OLLAMA_MODEL : config.openaiModel;
}

function getAnthropicClient() {
  return new Anthropic({ apiKey: config.anthropicApiKey });
}

export async function generateReply({ userText, history, emotion, uncertain, fusionReason }) {
  ensureLlmConfigured();

  const system = buildSystemPrompt({ emotion, uncertain, fusionReason });
  const messages = [
    ...history.filter((m) => m.role === "user" || m.role === "assistant"),
    { role: "user", content: userText },
  ];

  try {
    if (config.llmProvider === "anthropic") {
      const client = getAnthropicClient();
      const response = await client.messages.create({
        model: config.anthropicModel,
        max_tokens: 600,
        system,
        messages,
      });

      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join("\n")
        .trim();

      return { text, provider: "anthropic", model: config.anthropicModel };
    }

    // OpenAI or local Ollama (both OpenAI-compatible)
    const client = getOpenAiCompatibleClient();
    const model = getOpenAiCompatibleModel();
    const response = await client.chat.completions.create({
      model,
      max_tokens: 600,
      messages: [{ role: "system", content: system }, ...messages],
    });

    const text = response.choices[0]?.message?.content?.trim() || "";
    return { text, provider: config.llmProvider, model };
  } catch (error) {
    throw new LlmError(`LLM request failed: ${error.message}`, { cause: error });
  }
}

export async function* streamReply({ userText, history, emotion, uncertain, fusionReason }) {
  ensureLlmConfigured();

  const system = buildSystemPrompt({ emotion, uncertain, fusionReason });
  const messages = [
    ...history.filter((m) => m.role === "user" || m.role === "assistant"),
    { role: "user", content: userText },
  ];

  try {
    if (config.llmProvider === "anthropic") {
      const client = getAnthropicClient();
      const stream = await client.messages.stream({
        model: config.anthropicModel,
        max_tokens: 600,
        system,
        messages,
      });

      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
          yield event.delta.text;
        }
      }
      return;
    }

    // OpenAI or local Ollama (both OpenAI-compatible)
    const client = getOpenAiCompatibleClient();
    const model = getOpenAiCompatibleModel();
    const stream = await client.chat.completions.create({
      model,
      max_tokens: 600,
      stream: true,
      messages: [{ role: "system", content: system }, ...messages],
    });

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield delta;
    }
  } catch (error) {
    throw new LlmError(`LLM stream failed: ${error.message}`, { cause: error });
  }
}

export function getLlmStatus() {
  if (config.llmProvider === "ollama") {
    return {
      provider: "ollama",
      configured: true,
      model: OLLAMA_MODEL,
    };
  }

  if (config.llmProvider === "anthropic") {
    return {
      provider: "anthropic",
      configured: Boolean(config.anthropicApiKey),
      model: config.anthropicModel,
    };
  }

  return {
    provider: "openai",
    configured: Boolean(config.openaiApiKey),
    model: config.openaiModel,
  };
}