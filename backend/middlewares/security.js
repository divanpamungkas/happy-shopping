const zlib = require("zlib");
const cors = require("cors");
const logger = require("../utils/logger");

// 1. Security HTTP Headers (Helmet-grade, zero external dependency)
const securityHeaders = (req, res, next) => {
  res.removeHeader("X-Powered-By");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );
  if (process.env.NODE_ENV === "production") {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  next();
};

// 2. Strict CORS Allowlist
const defaultOrigins = [
  "https://happyshoppingindo.com",
  "https://www.happyshoppingindo.com",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://localhost:5174",
];
const envOrigins = String(process.env.CORS_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const allowedOrigins = new Set([...defaultOrigins, ...envOrigins]);

const corsMiddleware = cors({
  origin: (origin, cb) => {
    // Allow server-to-server / webhook / curl (no Origin header) & allowed frontend origins
    if (!origin || allowedOrigins.has(origin)) return cb(null, true);
    return cb(new Error("Origin tidak diizinkan oleh kebijakan CORS."));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Idempotency-Key"],
  maxAge: 86400,
});

// 3. Lightweight Gzip Compression untuk JSON API (> 1KB)
const gzipCompression = (req, res, next) => {
  const accept = String(req.headers["accept-encoding"] || "");
  if (!accept.includes("gzip")) return next();

  const origJson = res.json.bind(res);
  res.json = (body) => {
    try {
      const str = JSON.stringify(body);
      if (str.length < 1024) return origJson(body);
      const gz = zlib.gzipSync(Buffer.from(str, "utf8"));
      res.setHeader("Content-Encoding", "gzip");
      res.setHeader("Vary", "Accept-Encoding");
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Content-Length", gz.length);
      return res.end(gz);
    } catch {
      return origJson(body);
    }
  };
  next();
};

// 4. Sliding-Window Rate Limiter (in-memory dengan auto-cleanup agar anti memory-leak)
const createRateLimiter = ({
  windowMs = 60 * 1000,
  max = 120,
  message = "Terlalu banyak permintaan. Mohon tunggu sebentar lalu coba lagi.",
  keyPrefix = "rl",
} = {}) => {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [k, entry] of hits.entries()) {
      if (entry.resetAt <= now) hits.delete(k);
    }
  }, Math.max(30000, windowMs));
  if (typeof cleanup.unref === "function") cleanup.unref();

  return (req, res, next) => {
    const forwarded = String(req.headers["x-forwarded-for"] || "")
      .split(",")[0]
      .trim();
    const ip = forwarded || req.ip || req.socket?.remoteAddress || "unknown";
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();

    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
    } else {
      entry.count += 1;
    }

    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader(
      "X-RateLimit-Remaining",
      String(Math.max(0, max - entry.count)),
    );

    if (entry.count > max) {
      return res.status(429).json({ success: false, message });
    }
    next();
  };
};

// Pre-configured limiters
const apiRateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 300,
  keyPrefix: "api",
});

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message:
    "Terlalu banyak percobaan login/OTP. Silakan tunggu 15 menit lalu coba lagi.",
  keyPrefix: "auth",
});

const sensitiveActionLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 40,
  message: "Terlalu banyak permintaan transaksi dalam waktu singkat. Coba lagi sebentar.",
  keyPrefix: "tx",
});

// 5. Global Safe Error Handler (tidak membocorkan stack trace di production)
const globalErrorHandler = (err, req, res, _next) => {
  const status =
    err.statusCode ||
    (err.name === "MulterError" ? 400 : err.type === "entity.parse.failed" ? 400 : 500);

  logger.error("HTTP", `${req.method} ${req.originalUrl} unhandled error`, {
    status,
    message: err.message,
  });

  const safeMsg =
    status >= 500 && process.env.NODE_ENV === "production"
      ? "Terjadi kesalahan pada server. Silakan coba beberapa saat lagi."
      : err.message || "Terjadi kesalahan.";

  res.status(status).json({ success: false, message: safeMsg });
};

module.exports = {
  securityHeaders,
  corsMiddleware,
  gzipCompression,
  createRateLimiter,
  apiRateLimiter,
  authRateLimiter,
  sensitiveActionLimiter,
  globalErrorHandler,
};
