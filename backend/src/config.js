import dotenv from "dotenv";

dotenv.config();

const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  port: num(process.env.PORT, 3001),
  nodeEnv: process.env.NODE_ENV || "development",
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  mlServiceUrl: (process.env.ML_SERVICE_URL || "http://127.0.0.1:8080").replace(/\/$/, ""),
  mlPredictPath: process.env.ML_PREDICT_PATH || "/predictions/predict",
  mlRequestTimeoutMs: num(process.env.ML_REQUEST_TIMEOUT_MS, 30_000),
  llmProvider: (process.env.LLM_PROVIDER || "openai").toLowerCase(),
  openaiApiKey: process.env.OPENAI_API_KEY || "",
  openaiModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || "",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest",
  fusionLowConfidence: num(process.env.FUSION_LOW_CONFIDENCE, 0.45),
  fusionDisagreementGap: num(process.env.FUSION_DISAGREEMENT_GAP, 0.15),
  sessionMaxMessages: num(process.env.SESSION_MAX_MESSAGES, 40),
  disclaimer:
    "This assistant offers wellbeing support only. It is not a substitute for professional mental-health care.",
};
