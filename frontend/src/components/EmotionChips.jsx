const MODALITY_LABELS = {
  text: "Text",
  image: "Face",
  audio: "Voice",
};

function formatLabel(raw) {
  if (!raw) return "—";
  return raw.replace(/_/g, " ").toLowerCase();
}

function formatConfidence(value) {
  if (value == null || Number.isNaN(Number(value))) return "";
  return `${Math.round(Number(value) * 100)}%`;
}

export default function EmotionChips({ modalities, fusion, warnings }) {
  if (!modalities && !fusion) return null;

  const entries = Object.entries(modalities || {}).filter(([, prediction]) => prediction?.label);

  return (
    <div className="emotion-chips-wrap">
      <div className="emotion-chips">
        {entries.map(([modality, prediction]) => (
          <span key={modality} className="emotion-chip">
            <span className="emotion-chip-modality">{MODALITY_LABELS[modality] || modality}</span>
            <span className="emotion-chip-value">{formatLabel(prediction.label)}</span>
            {prediction.confidence != null && (
              <span className="emotion-chip-conf">{formatConfidence(prediction.confidence)}</span>
            )}
          </span>
        ))}

        {fusion?.emotion && (
          <span
            className={`emotion-chip emotion-chip-fused${fusion.uncertain ? " emotion-chip-uncertain" : ""}`}
          >
            <span className="emotion-chip-modality">Overall</span>
            <span className="emotion-chip-value">{formatLabel(fusion.emotion)}</span>
            {fusion.uncertain && <span className="emotion-chip-conf">uncertain</span>}
          </span>
        )}
      </div>

      {warnings?.length > 0 && (
        <p className="emotion-warnings">{warnings.join(" ")}</p>
      )}
    </div>
  );
}
