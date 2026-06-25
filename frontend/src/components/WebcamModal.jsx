export default function WebcamModal({ videoRef, error, onCapture, onClose }) {
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Webcam capture">
      <div className="modal-card">
        <div className="modal-header">
          <h3>Capture expression</h3>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {error ? (
          <p className="modal-error">{error}</p>
        ) : (
          <video ref={videoRef} className="webcam-preview" autoPlay playsInline muted />
        )}

        <div className="modal-actions">
          <button type="button" className="tool-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="tool-btn tool-btn-primary" onClick={onCapture} disabled={Boolean(error)}>
            Use photo
          </button>
        </div>
      </div>
    </div>
  );
}
