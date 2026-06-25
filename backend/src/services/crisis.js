/**
 * Simple, reviewable crisis detection.
 * Kept separate from LLM logic so patterns and resources are easy to audit.
 */

const CRISIS_PATTERNS = [
  /\b(kill myself|suicide|suicidal|end my life|want to die|don't want to live|do not want to live)\b/i,
  /\b(hurt myself|self[- ]?harm|cutting myself|cut myself)\b/i,
  /\b(overdose|end it all|no reason to live|better off dead)\b/i,
  /\b(can't go on|cannot go on|give up on life)\b/i,
];

export const CRISIS_RESOURCES = {
  us: {
    label: "988 Suicide & Crisis Lifeline (US)",
    contact: "Call or text 988",
    url: "https://988lifeline.org/",
  },
  international: {
    label: "International Association for Suicide Prevention",
    contact: "Find a helpline in your country",
    url: "https://www.iasp.info/resources/Crisis_Centres/",
  },
};

export function detectCrisis(text) {
  if (!text || typeof text !== "string") {
    return { isCrisis: false };
  }

  const matched = CRISIS_PATTERNS.find((pattern) => pattern.test(text));
  return {
    isCrisis: Boolean(matched),
    matchedPattern: matched?.source ?? null,
  };
}

export function buildCrisisResponse() {
  return [
    "I'm really glad you reached out. What you're describing sounds incredibly heavy, and you deserve real support from someone who can be there with you right now.",
    "",
    "**Please reach out now:**",
    `- **${CRISIS_RESOURCES.us.label}** — ${CRISIS_RESOURCES.us.contact} (${CRISIS_RESOURCES.us.url})`,
    `- **${CRISIS_RESOURCES.international.label}** — ${CRISIS_RESOURCES.international.contact} (${CRISIS_RESOURCES.international.url})`,
    "",
    "If you're in immediate danger, contact local emergency services.",
    "",
    "I'm here with you, but I'm not a substitute for professional care.",
  ].join("\n");
}
