import multer from "multer";

const MAX_FILE_BYTES = 12 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 2,
  },
  fileFilter(_req, file, cb) {
    if (file.fieldname === "image") {
      if (!file.mimetype?.startsWith("image/")) {
        return cb(new Error("Image must be an image/* file."));
      }
    }

    if (file.fieldname === "audio") {
      if (!file.mimetype?.startsWith("audio/") && file.mimetype !== "application/octet-stream") {
        return cb(new Error("Audio must be an audio/* file."));
      }
    }

    cb(null, true);
  },
});

export const chatUpload = upload.fields([
  { name: "image", maxCount: 1 },
  { name: "audio", maxCount: 1 },
]);

export function parseRequestInputs(req) {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : null;

  const imageFile = req.files?.image?.[0];
  const audioFile = req.files?.audio?.[0];

  return {
    text,
    sessionId: sessionId || null,
    imageBuffer: imageFile?.buffer?.length ? imageFile.buffer : null,
    audioBuffer: audioFile?.buffer?.length ? audioFile.buffer : null,
    warnings: collectUploadWarnings({ imageFile, audioFile }),
  };
}

function collectUploadWarnings({ imageFile, audioFile }) {
  const warnings = [];

  if (imageFile && !imageFile.buffer?.length) {
    warnings.push("Image file was empty and ignored.");
  }
  if (audioFile && !audioFile.buffer?.length) {
    warnings.push("Audio file was empty and ignored.");
  }

  return warnings;
}
