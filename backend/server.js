const express = require("express");
const dotenv = require("dotenv");
dotenv.config();

const { uploadDir } = require("./config/upload");
const { initDatabaseSchema } = require("./config/schema");
const {
  securityHeaders,
  corsMiddleware,
  gzipCompression,
  apiRateLimiter,
  globalErrorHandler,
} = require("./middlewares/security");
const { syncActiveKomerceShipments } = require("./services/orderCoreService");

// Modular Route Groups (MVC + Service Pattern)
const authRoutes = require("./routes/authRoutes");
const uploadRoutes = require("./routes/uploadRoutes");
const catalogRoutes = require("./routes/catalogRoutes");
const shippingRoutes = require("./routes/shippingRoutes");
const addressRoutes = require("./routes/addressRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const orderRoutes = require("./routes/orderRoutes");
const financeRoutes = require("./routes/financeRoutes");
const adminChatRoutes = require("./routes/adminChatRoutes");

const app = express();
const PORT = process.env.PORT || 5001;

// Trust reverse proxy (LiteSpeed / cPanel / Cloudflare) agar rate-limiter & IP akurat
app.set("trust proxy", 1);

// Global Security, CORS, Compression & Body Parsing
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(gzipCompression);
app.use(
  express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  }),
);

// Static uploads dengan cache header 7 hari untuk beban server lebih ringan
app.use(
  "/uploads-happy-shopping",
  express.static(uploadDir, { maxAge: "7d", etag: true }),
);

// Global API rate limiter (kecualikan webhook payment/shipping agar tidak pernah kena limit)
app.use("/api", (req, res, next) => {
  if (req.path.includes("/webhook") || req.path.includes("/notification") || req.path.includes("/callback")) {
    return next();
  }
  return apiRateLimiter(req, res, next);
});

// Mount Modular Routes
app.use(authRoutes);
app.use(uploadRoutes);
app.use(catalogRoutes);
app.use(shippingRoutes);
app.use(addressRoutes);
app.use(paymentRoutes);
app.use(orderRoutes);
app.use(financeRoutes);
app.use(adminChatRoutes);

app.get("/api/health", (_, res) =>
  res.json({ success: true, message: "Happy Shopping API is running." }),
);

// Global Safe Error Handler
app.use(globalErrorHandler);

initDatabaseSchema()
  .then(() => {
    app.listen(PORT, () =>
      console.log(`Happy Shopping API running on port ${PORT}`),
    );
    // Auto-sync status pengiriman Komerce tiap 15 menit (otomatis deteksi Delivered & Return/RTS)
    const syncTimer = setInterval(syncActiveKomerceShipments, 15 * 60 * 1000);
    if (typeof syncTimer.unref === "function") syncTimer.unref();
  })
  .catch((e) => {
    console.error("Failed to init database:");
    console.error("  message:", e.message);
    console.error("  code:", e.code);
    console.error("  errno:", e.errno);
    console.error("  sqlState:", e.sqlState);
    console.error("  stack:", e.stack);
    process.exit(1);
  });
