import { config } from "../config.js";
import { fuseEmotions } from "./fusion.js";
import { predictEmotions } from "./mlClient.js";

export async function analyzeInputs({ text, imageBuffer, audioBuffer }) {
  const { modalities, mlAvailable, mlError } = await predictEmotions({
    text,
    imageBuffer,
    audioBuffer,
  });

  const fusion = fuseEmotions(modalities, {
    lowConfidence: config.fusionLowConfidence,
    disagreementGap: config.fusionDisagreementGap,
  });

  return {
    modalities,
    fusion,
    mlAvailable,
    mlError,
  };
}
