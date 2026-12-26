const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const multer = require("multer");

const uploadDir = path.join(__dirname, "..", "uploads-happy-shopping");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const sanitizeFilename = (originalName) => {
  const ext = path.extname(String(originalName || "")).toLowerCase().replace(/[^a-z0-9.]/g, "");
  const base = path
    .basename(String(originalName || "file"), ext)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 40);
  const rand = crypto.randomBytes(4).toString("hex");
  return `${Date.now()}-${rand}-${base || "file"}${ext}`;
};

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) => cb(null, sanitizeFilename(file.originalname)),
});

const ALLOWED_IMAGE_EXT = /\.(jpeg|jpg|png|gif|webp)$/i;
const ALLOWED_IMAGE_MIME = /^image\/(jpeg|jpg|png|gif|webp)$/i;

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_, file, cb) => {
    const extOk = ALLOWED_IMAGE_EXT.test(path.extname(file.originalname || ""));
    const mimeOk = ALLOWED_IMAGE_MIME.test(file.mimetype || "");
    if (extOk && mimeOk) return cb(null, true);
    cb(new Error("Hanya file gambar (JPG, PNG, GIF, WebP) maksimal 5MB yang diperbolehkan."));
  },
});

const ALLOWED_VIDEO_EXT = /\.(mp4|webm|mov|m4v|mkv)$/i;
const ALLOWED_VIDEO_MIME = /^(video\/(mp4|webm|quicktime|x-matroska|x-m4v)|application\/octet-stream)$/i;

const uploadVideo = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (_, file, cb) => {
    const extOk = ALLOWED_VIDEO_EXT.test(path.extname(file.originalname || ""));
    const mimeOk = ALLOWED_VIDEO_MIME.test(file.mimetype || "");
    if (extOk && mimeOk) return cb(null, true);
    cb(new Error("Hanya file video (MP4, WebM, MOV) maksimal 50MB yang diperbolehkan."));
  },
});

module.exports = { uploadDir, upload, uploadVideo };
