/**
 * Maps raw model labels into one shared emotion vocabulary for fusion.
 * Keys are normalized (lowercase); values are canonical unified labels.
 */
export const LABEL_TO_UNIFIED = {
  // Text sentiment
  negative: "sad",
  neutral: "neutral",
  positive: "happy",

  // Face (FER-2013)
  angry: "angry",
  disgust: "uncomfortable",
  fear: "anxious",
  happy: "happy",
  sad: "sad",
  surprise: "surprised",
  neutral_face: "neutral",

  // Common audio labels (RAVDESS-style; extend via your audio_label_map.json)
  calm: "calm",
  neutral_audio: "neutral",
  happy_audio: "happy",
  sad_audio: "sad",
  angry_audio: "angry",
  fearful: "anxious",
  disgust_audio: "uncomfortable",
  surprised: "surprised",
};

const DIRECT_ALIASES = {
  Neutral: "neutral",
  Happy: "happy",
  Sad: "sad",
  Angry: "angry",
  Fear: "anxious",
  Surprise: "surprised",
  Disgust: "uncomfortable",
  NEGATIVE: "sad",
  NEUTRAL: "neutral",
  POSITIVE: "happy",
};

export function mapLabelToUnified(rawLabel) {
  if (!rawLabel || typeof rawLabel !== "string") {
    return "neutral";
  }

  if (DIRECT_ALIASES[rawLabel]) {
    return DIRECT_ALIASES[rawLabel];
  }

  const normalized = rawLabel.trim().toLowerCase().replace(/\s+/g, "_");
  return LABEL_TO_UNIFIED[normalized] || normalized.replace(/_audio$|_face$/, "") || "neutral";
}

/**
 * Confidence-weighted fusion across modalities.
 *
 * Each modality contributes its unified label weighted by softmax confidence.
 * Flags uncertainty when confidences are low or modalities disagree strongly.
 */
export function fuseEmotions(modalities, options = {}) {
  const lowConfidence = options.lowConfidence ?? 0.45;
  const disagreementGap = options.disagreementGap ?? 0.15;

  const votes = [];
  const weights = {};

  for (const [modality, prediction] of Object.entries(modalities || {})) {
    if (!prediction?.label) continue;

    const unified = mapLabelToUnified(prediction.label);
    const confidence = Number(prediction.confidence) || 0;

    votes.push({ modality, label: prediction.label, unified, confidence });
    weights[unified] = (weights[unified] || 0) + confidence;
  }

  if (votes.length === 0) {
    return {
      emotion: null,
      confidence: 0,
      weights: {},
      votes: [],
      uncertain: true,
      reason: "no_predictions",
    };
  }

  const ranked = Object.entries(weights).sort((a, b) => b[1] - a[1]);
  const [winner, winnerWeight] = ranked[0];
  const totalWeight = ranked.reduce((sum, [, w]) => sum + w, 0);
  const runnerUpWeight = ranked[1]?.[1] ?? 0;

  const winnerVotes = votes.filter((vote) => vote.unified === winner);
  const avgWinnerConfidence =
    winnerVotes.reduce((sum, vote) => sum + vote.confidence, 0) / winnerVotes.length;

  const maxInputConfidence = Math.max(...votes.map((vote) => vote.confidence));
  const normalizedGap =
    totalWeight > 0 ? (winnerWeight - runnerUpWeight) / totalWeight : 0;

  const highConfidenceLabels = new Set(
    votes.filter((vote) => vote.confidence >= lowConfidence).map((vote) => vote.unified),
  );
  const modalityDisagreement = highConfidenceLabels.size > 1;
  const lowConfidenceOverall = maxInputConfidence < lowConfidence;
  const closeFusionRace = ranked.length > 1 && normalizedGap < disagreementGap;

  const uncertain =
    lowConfidenceOverall || closeFusionRace || modalityDisagreement || avgWinnerConfidence < lowConfidence;

  let reason = null;
  if (uncertain) {
    if (lowConfidenceOverall) reason = "low_confidence";
    else if (modalityDisagreement) reason = "modality_disagreement";
    else if (closeFusionRace) reason = "close_fusion_race";
    else reason = "low_winner_confidence";
  }

  return {
    emotion: winner,
    confidence: round(avgWinnerConfidence, 4),
    fusedShare: round(totalWeight > 0 ? winnerWeight / totalWeight : 0, 4),
    weights: Object.fromEntries(
      Object.entries(weights).map(([label, weight]) => [label, round(weight, 4)]),
    ),
    votes,
    uncertain,
    reason,
  };
}

function round(value, digits) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
