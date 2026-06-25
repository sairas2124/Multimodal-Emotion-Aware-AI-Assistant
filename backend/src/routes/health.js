import { Router } from "express";
import { config } from "../config.js";
import { checkMlHealth } from "../services/mlClient.js";
import { getLlmStatus } from "../services/llm.js";

const router = Router();

router.get("/health", async (_req, res) => {
  const ml = await checkMlHealth();
  const llm = getLlmStatus();

  res.json({
    status: "ok",
    disclaimer: config.disclaimer,
    ml: {
      url: config.mlServiceUrl,
      healthy: ml.ok,
      detail: ml.ok ? ml.body : ml.error || ml.body,
    },
    llm,
  });
});

export default router;
