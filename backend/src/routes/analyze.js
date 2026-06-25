import { Router } from "express";
import { config } from "../config.js";
import { analyzeInputs } from "../services/analyze.js";
import { chatUpload, parseRequestInputs } from "../middleware/upload.js";

const router = Router();

router.post("/analyze", chatUpload, async (req, res, next) => {
  try {
    const { text, imageBuffer, audioBuffer, warnings } = parseRequestInputs(req);

    if (!text && !imageBuffer && !audioBuffer) {
      return res.status(400).json({
        error: "Provide at least one of: text, image, or audio.",
      });
    }

    const analysis = await analyzeInputs({ text, imageBuffer, audioBuffer });

    res.json({
      success: true,
      disclaimer: config.disclaimer,
      modalities: analysis.modalities,
      fusion: analysis.fusion,
      mlAvailable: analysis.mlAvailable,
      mlError: analysis.mlError,
      warnings,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
