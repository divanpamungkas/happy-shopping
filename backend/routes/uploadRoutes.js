const express = require("express");
const { authenticateToken } = require("../middlewares/auth");
const { upload, uploadVideo } = require("../config/upload");

const router = express.Router();

router.post(
  "/api/upload",
  authenticateToken,
  upload.single("file"),
  (req, res) => {
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, message: "File tidak ditemukan." });
    res.json({
      success: true,
      data: { url: `/uploads-happy-shopping/${req.file.filename}` },
    });
  },
);

router.post(
  "/api/upload/multiple",
  authenticateToken,
  upload.array("files", 10),
  (req, res) => {
    const urls = (req.files || []).map(
      (f) => `/uploads-happy-shopping/${f.filename}`,
    );
    res.json({ success: true, data: urls });
  },
);

router.post("/api/upload/video", authenticateToken, (req, res) => {
  uploadVideo.single("file")(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        success: false,
        message:
          err.code === "LIMIT_FILE_SIZE"
            ? "Ukuran video maksimal 50MB."
            : err.message || "Gagal mengupload video.",
      });
    }
    if (!req.file) {
      return res
        .status(400)
        .json({ success: false, message: "File video tidak ditemukan." });
    }
    res.json({
      success: true,
      data: { url: `/uploads-happy-shopping/${req.file.filename}` },
    });
  });
});


module.exports = router;
