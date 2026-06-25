import { Router } from "express";
import { config } from "../config.js";
import { analyzeInputs } from "../services/analyze.js";
import { buildCrisisResponse, detectCrisis } from "../services/crisis.js";
import { generateReply, streamReply, LlmError } from "../services/llm.js";
import {
  appendMessages,
  formatHistoryForLlm,
  getOrCreateSession,
  getRecentHistory,
  getSession,
} from "../services/sessions.js";
import { chatUpload, parseRequestInputs } from "../middleware/upload.js";

const router = Router();

function wantsStream(req) {
  return req.query.stream === "1" || req.query.stream === "true";
}

function buildMetadataPayload({ sessionId, analysis, warnings, crisis }) {
  return {
    sessionId,
    disclaimer: config.disclaimer,
    modalities: analysis.modalities,
    fusion: analysis.fusion,
    mlAvailable: analysis.mlAvailable,
    mlError: analysis.mlError,
    warnings,
    crisis: crisis.isCrisis,
  };
}

router.post("/chat", chatUpload, async (req, res, next) => {
  try {
    const { text, sessionId: incomingSessionId, imageBuffer, audioBuffer, warnings } =
      parseRequestInputs(req);

    if (!text) {
      return res.status(400).json({ error: "text is required." });
    }

    const session = getOrCreateSession(incomingSessionId);
    const history = formatHistoryForLlm(getRecentHistory(session.id));
    const crisis = detectCrisis(text);

    const analysis = await analyzeInputs({ text, imageBuffer, audioBuffer });
    const emotion = analysis.fusion.emotion || "neutral";
    const uncertain = analysis.fusion.uncertain;

    if (crisis.isCrisis) {
      const reply = buildCrisisResponse();

      appendMessages(session.id, [
        { role: "user", content: text, meta: { crisis: true } },
        {
          role: "assistant",
          content: reply,
          meta: { crisis: true, modalities: analysis.modalities, fusion: analysis.fusion },
        },
      ]);

      return res.json({
        success: true,
        sessionId: session.id,
        reply,
        crisis: true,
        ...buildMetadataPayload({ sessionId: session.id, analysis, warnings, crisis }),
      });
    }

    if (wantsStream(req)) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();

      res.write(
        `event: metadata\ndata: ${JSON.stringify(
          buildMetadataPayload({ sessionId: session.id, analysis, warnings, crisis }),
        )}\n\n`,
      );

      let fullReply = "";

      try {
        for await (const token of streamReply({
          userText: text,
          history,
          emotion,
          uncertain,
          fusionReason: analysis.fusion.reason,
        })) {
          fullReply += token;
          res.write(`event: token\ndata: ${JSON.stringify({ text: token })}\n\n`);
        }
      } catch (error) {
        const message =
          error instanceof LlmError
            ? error.message
            : "The assistant could not generate a reply right now.";
        res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
        res.write("event: done\ndata: {}\n\n");
        return res.end();
      }

      appendMessages(session.id, [
        { role: "user", content: text, meta: { modalities: analysis.modalities, fusion: analysis.fusion } },
        {
          role: "assistant",
          content: fullReply,
          meta: { emotion, uncertain, fusion: analysis.fusion },
        },
      ]);

      res.write("event: done\ndata: {}\n\n");
      return res.end();
    }

    let reply;

    try {
      const llmResult = await generateReply({
        userText: text,
        history,
        emotion,
        uncertain,
        fusionReason: analysis.fusion.reason,
      });
      reply = llmResult.text;
    } catch (error) {
      const message =
        error instanceof LlmError
          ? error.message
          : "The assistant could not generate a reply right now.";

      return res.status(503).json({
        success: false,
        sessionId: session.id,
        error: message,
        ...buildMetadataPayload({ sessionId: session.id, analysis, warnings, crisis }),
      });
    }

    if (!reply) {
      reply = uncertain
        ? "I'm not totally sure how you're feeling right now — want to tell me a bit more?"
        : "I'm here with you. Want to share a little more about what's on your mind?";
    }

    appendMessages(session.id, [
      { role: "user", content: text, meta: { modalities: analysis.modalities, fusion: analysis.fusion } },
      {
        role: "assistant",
        content: reply,
        meta: { emotion, uncertain, fusion: analysis.fusion },
      },
    ]);

    res.json({
      success: true,
      sessionId: session.id,
      reply,
      crisis: false,
      ...buildMetadataPayload({ sessionId: session.id, analysis, warnings, crisis }),
    });
  } catch (error) {
    next(error);
  }
});

router.get("/session/:sessionId", (req, res) => {
  const session = getSession(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: "Session not found." });
  }

  res.json({
    sessionId: session.id,
    messages: session.messages,
    disclaimer: config.disclaimer,
  });
});

export default router;
