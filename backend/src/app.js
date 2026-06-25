import express from "express";
import cors from "cors";
import { config } from "./config.js";
import analyzeRouter from "./routes/analyze.js";
import chatRouter from "./routes/chat.js";
import healthRouter from "./routes/health.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.get("/", (_req, res) => {
    res.json({
      name: "Multimodal Emotion-Aware AI Assistant API",
      disclaimer: config.disclaimer,
      endpoints: {
        health: "GET /api/health",
        analyze: "POST /api/analyze",
        chat: "POST /api/chat",
        chatStream: "POST /api/chat?stream=1",
        session: "GET /api/session/:sessionId",
      },
    });
  });

  app.use("/api", healthRouter);
  app.use("/api", analyzeRouter);
  app.use("/api", chatRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
