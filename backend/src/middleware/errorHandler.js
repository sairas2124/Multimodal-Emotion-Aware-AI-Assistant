import multer from "multer";

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: "Not found." });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file is too large (max 12 MB)."
        : err.message;
    return res.status(400).json({ error: message });
  }

  if (err?.message?.includes("Image must") || err?.message?.includes("Audio must")) {
    return res.status(400).json({ error: err.message });
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error." });
}
