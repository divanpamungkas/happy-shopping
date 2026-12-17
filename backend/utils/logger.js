const fs = require("fs");
const path = require("path");

const logDir = path.join(__dirname, "..", "logs");
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

const SENSITIVE_KEYS = [
  "secret",
  "password",
  "token",
  "authorization",
  "key",
  "api_key",
  "apikey",
  "signature",
  "doku_secret_key",
  "rajaongkir_api_key",
];

const redact = (value, depth = 0) => {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const lower = k.toLowerCase();
    if (SENSITIVE_KEYS.some((s) => lower.includes(s))) {
      out[k] = "[REDACTED]";
    } else {
      out[k] = redact(v, depth + 1);
    }
  }
  return out;
};

const writeLog = (level, scope, message, meta = null) => {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta !== null && meta !== undefined ? { meta: redact(meta) } : {}),
  };
  const line = JSON.stringify(entry);

  if (level === "ERROR") {
    console.error(`[${entry.timestamp}] [${scope}] ERROR: ${message}`, meta ? redact(meta) : "");
  } else if (level === "WARN") {
    console.warn(`[${entry.timestamp}] [${scope}] WARN: ${message}`, meta ? redact(meta) : "");
  } else {
    console.log(`[${entry.timestamp}] [${scope}] INFO: ${message}`);
  }

  try {
    fs.appendFileSync(path.join(logDir, "integration.log"), `${line}\n`, "utf8");
    if (level === "ERROR") {
      fs.appendFileSync(path.join(logDir, "error.log"), `${line}\n`, "utf8");
    }
  } catch (err) {
    console.error("[LOGGER] Failed to write log file:", err.message);
  }
};

module.exports = {
  info: (scope, message, meta) => writeLog("INFO", scope, message, meta),
  warn: (scope, message, meta) => writeLog("WARN", scope, message, meta),
  error: (scope, message, meta) => writeLog("ERROR", scope, message, meta),
};
