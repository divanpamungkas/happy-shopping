const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const dotenv = require("dotenv");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const https = require("https");
const nodemailer = require("nodemailer");
const logger = require("./utils/logger");
const dokuService = require("./services/dokuService");
const rajaOngkirService = require("./services/rajaOngkirService");
const komerceDeliveryService = require("./services/komerceDeliveryService");

dotenv.config();
console.log("STEP 1 ENV OK");
const app = express();
console.log("STEP 2 EXPRESS OK");
const PORT = process.env.PORT || 5001;
const JWT_SECRET = process.env.JWT_SECRET || "happy_shopping_secret";
const FONNTE_TOKEN = process.env.FONNTE_TOKEN || "";
const getDefaultShippingOrigin = () =>
  (process.env.RAJAONGKIR_ORIGIN || process.env.SHIPPING_ORIGIN || "").trim();

app.use(
  cors({
    origin: [
      "https://happyshoppingindo.com",
      "https://www.happyshoppingindo.com",
      "http://localhost:3000",
      "http://localhost:5173",
    ],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
app.use(
  express.json({
    limit: "10mb",
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString("utf8");
    },
  }),
);

const uploadDir = path.join(__dirname, "uploads-happy-shopping");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
app.use("/uploads-happy-shopping", express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, uploadDir),
  filename: (_, file, cb) =>
    cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`),
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ok = /jpeg|jpg|png|gif|webp/i.test(path.extname(file.originalname));
    cb(ok ? null : new Error("Hanya file gambar yang diperbolehkan"), ok);
  },
});

const uploadVideo = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ok = /mp4|webm|mov|m4v|mkv/i.test(path.extname(file.originalname));
    cb(
      ok
        ? null
        : new Error("Hanya file video (MP4, WebM, MOV) maksimal 50MB yang diperbolehkan"),
      ok,
    );
  },
});

const DEFAULT_COURIER_TRACKING_URLS = {
  jne: "https://www.jne.co.id/tracking-package?awb={awb}",
  jnt: "https://jet.co.id/track?awb={awb}",
  sicepat: "https://www.sicepat.com/checkAwb/{awb}",
  ide: "https://idexpress.com/lacak-paket/?waybill={awb}",
  idexpress: "https://idexpress.com/lacak-paket/?waybill={awb}",
  truck: "https://idexpress.com/lacak-paket/?waybill={awb}",
  idtruck: "https://idexpress.com/lacak-paket/?waybill={awb}",
  spx: "https://spx.co.id/track?{awb}",
  sap: "https://www.sapx.id/tracking?awb={awb}",
};

const resolveCourierTrackingUrl = async (courier, awb, service = "") => {
  const cleanAwb = String(awb || "").trim();
  if (!cleanAwb) return null;
  const c = String(courier || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  const svc = String(service || "").trim().toUpperCase();

  let keyName = c;
  if (c === "idexpress" || c === "ide") keyName = "ide";
  if (c === "truck" || c === "idtruck" || /TRUCK|JTR|GOKIL|CARGO|DRG/i.test(svc)) {
    keyName = c === "jne" ? "jne" : c === "sicepat" ? "sicepat" : "truck";
  }
  if (c.includes("spx") || c.includes("shopee")) keyName = "spx";
  if (c.includes("jnt") || c === "jt") keyName = "jnt";
  if (c.includes("sicepat")) keyName = "sicepat";
  if (c.includes("jne")) keyName = "jne";
  if (c.includes("sap")) keyName = "sap";

  let template = DEFAULT_COURIER_TRACKING_URLS[keyName] || null;
  try {
    const settingKey = `tracking_url_${keyName}`;
    const [rows] = await db.query(
      "SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1",
      [settingKey],
    );
    if (rows.length && String(rows[0].setting_value || "").trim()) {
      template = String(rows[0].setting_value).trim();
    }
  } catch {
    // fallback ke default
  }
  if (!template) return null;
  return template.includes("{awb}")
    ? template.replace(/\{awb\}/g, encodeURIComponent(cleanAwb))
    : `${template}${encodeURIComponent(cleanAwb)}`;
};

const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "happy_shopping",
  waitForConnections: true,
  connectionLimit: 10,
});

// ============ HELPERS ============

const authenticateToken = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token)
    return res
      .status(401)
      .json({ success: false, message: "Token tidak ditemukan." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(403).json({ success: false, message: "Token tidak valid." });
  }
};

const authorizeRoles =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ success: false, message: "Akses ditolak." });
    }
    next();
  };

const MEMBER_ROLES = ["pembeli", "seller"];
const isMember = (role) => MEMBER_ROLES.includes(role);
const isStoreOwner = (user, sellerId) =>
  user.role === "admin" || user.id === sellerId;

const generateOtp = () => String(Math.floor(100000 + Math.random() * 900000));

// ============ WHATSAPP (FONNTE) ============

const formatWaNumber = (phone) => {
  if (!phone) return null;
  let n = String(phone).replace(/\D/g, "");
  if (!n) return null;
  if (n.startsWith("0")) n = "62" + n.slice(1);
  else if (n.startsWith("8")) n = "62" + n;
  else if (!n.startsWith("62")) n = "62" + n;
  return n;
};

const sendWhatsApp = ({ target, message, delay = 2 }) =>
  new Promise((resolve) => {
    if (!FONNTE_TOKEN) {
      console.warn("[WA] FONNTE_TOKEN belum diset, skip pengiriman.");
      return resolve({ success: false, reason: "no_token" });
    }

    const to = formatWaNumber(target);
    if (!to) {
      console.warn("[WA] Nomor tidak valid:", target);
      return resolve({ success: false, reason: "invalid_number" });
    }

    const postData = new URLSearchParams({
      target: to,
      message,
      countryCode: "62",
      delay: String(delay),
    }).toString();

    const req = https.request(
      "https://api.fonnte.com/send",
      {
        method: "POST",
        headers: {
          Authorization: FONNTE_TOKEN,
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            console.log("[WA SENT]", to, json);
            resolve({ success: json.status === true, data: json });
          } catch {
            resolve({ success: false, error: "Invalid JSON", raw: data });
          }
        });
      },
    );

    req.on("error", (err) => {
      console.error("[WA ERROR]", err.message);
      resolve({ success: false, error: err.message });
    });

    req.write(postData);
    req.end();
  });

const waTemplates = {
  otp: ({ code }) => `🔐 *KODE VERIFIKASI HAPPY SHOPPING*

Kode OTP Anda: *${code}*

Berlaku 10 menit. Jangan bagikan kode ini kepada siapa pun.`,

  resetPassword: ({ code, name }) => `🔐 *RESET PASSWORD HAPPY SHOPPING*

Halo${name ? ` *${name}*` : ""},

Kode reset password Anda: *${code}*

Kode berlaku 10 menit. Jika Anda tidak meminta reset password, abaikan pesan ini dan segera ganti password Anda.
`,
};

const getMailTransporter = () => {
  const host = (process.env.SMTP_HOST || "").trim();
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const secure = String(process.env.SMTP_SECURE || "false").toLowerCase() === "true";
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  if (!host || !user || !pass) return null;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    family: 4,
    auth: { user, pass },
    tls: { rejectUnauthorized: false },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
};

const maskEmail = (email) => {
  const str = String(email || "").trim();
  const parts = str.split("@");
  if (parts.length !== 2) return str;
  const local = parts[0];
  const visible = local.length <= 2 ? local[0] || "*" : local.slice(0, 2);
  return `${visible}***@${parts[1]}`;
};

const sendEmail = async ({ to, subject, text, html }) => {
  const transporter = getMailTransporter();
  if (!transporter) {
    logger.warn("EMAIL", "SMTP belum dikonfigurasi, skip pengiriman email", { to, subject });
    return { success: false, reason: "smtp_not_configured" };
  }
  const from =
    (process.env.MAIL_FROM || "").trim() ||
    `Happy Shopping <${process.env.SMTP_USER}>`;
  try {
    const info = await transporter.sendMail({ from, to, subject, text, html });
    logger.info("EMAIL", "OTP email sent", {
      to: maskEmail(to),
      subject,
      messageId: info.messageId,
    });
    return { success: true, messageId: info.messageId };
  } catch (err) {
    logger.error("EMAIL", "Failed sending OTP email", {
      to: maskEmail(to),
      subject,
      error: err.message,
    });
    return { success: false, error: err.message };
  }
};

const buildOtpEmailHtml = ({ title, greeting, intro, code }) => `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f5f6f8; padding:24px;">
    <div style="max-width:480px; margin:0 auto; background:#ffffff; border:1px solid #e5e7eb; border-radius:12px; overflow:hidden;">
      <div style="background:#126d92; padding:18px 24px; color:#ffffff;">
        <h2 style="margin:0; font-size:18px; font-weight:700;">Happy Shopping</h2>
      </div>
      <div style="padding:24px; color:#111827;">
        <h3 style="margin:0 0 8px; font-size:16px;">${title}</h3>
        <p style="margin:0 0 12px; font-size:14px; color:#4b5563;">${greeting}</p>
        <p style="margin:0 0 18px; font-size:14px; color:#4b5563; line-height:1.5;">${intro}</p>
        <div style="background:#edf7fb; border:1px dashed #126d92; border-radius:10px; padding:16px; text-align:center; margin:0 0 18px;">
          <span style="font-size:30px; font-weight:800; letter-spacing:8px; color:#0e5876; font-family:monospace;">${code}</span>
        </div>
        <p style="margin:0; font-size:12px; color:#6b7280;">
          Kode ini berlaku selama <strong>10 menit</strong>. Demi keamanan akun Anda, jangan bagikan kode ini kepada siapa pun.
        </p>
      </div>
      <div style="background:#f9fafb; border-top:1px solid #f3f4f6; padding:12px 24px; font-size:11px; color:#9ca3af; text-align:center;">
        © ${new Date().getFullYear()} Happy Shopping • PT Sehat Sejahtera Selalu
      </div>
    </div>
  </div>
`;

const createAndSendOtp = async (userId, email, name) => {
  const code = generateOtp();

  await db.query(
    "UPDATE otp_codes SET used = 1 WHERE user_id = ? AND used = 0",
    [userId],
  );

  await db.query(
    "INSERT INTO otp_codes (user_id, code, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))",
    [userId, code],
  );

  const result = await sendEmail({
    to: email,
    subject: `${code} adalah kode verifikasi akun Happy Shopping Anda`,
    text: `Halo ${name || "Pengguna"},\n\nKode verifikasi (OTP) akun Happy Shopping Anda adalah: ${code}\n\nKode berlaku 10 menit. Jangan bagikan kode ini kepada siapa pun.`,
    html: buildOtpEmailHtml({
      title: "Verifikasi Akun Anda",
      greeting: `Halo${name ? ` ${name}` : ""},`,
      intro: "Masukkan kode OTP berikut di halaman pendaftaran untuk memverifikasi akun Happy Shopping Anda:",
      code,
    }),
  });

  if (!result.success) {
    console.error("[OTP EMAIL GAGAL]", result);
  }

  return result;
};

const hasStoreSetup = (user) => !!(user.store_address && user.store_origin_id);

const ensureOtpTable = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS otp_codes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      code VARCHAR(6) NOT NULL,
      expires_at DATETIME NOT NULL,
      used TINYINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
};

const ensurePasswordResetsTable = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      code VARCHAR(6) NOT NULL,
      expires_at DATETIME NOT NULL,
      used TINYINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
};

const ensureEmailVerifiedColumn = async () => {
  try {
    await db.query(
      "ALTER TABLE users ADD COLUMN email_verified TINYINT NOT NULL DEFAULT 1",
    );
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
  }
};

const ensureDokuAndShippingSchema = async () => {
  await db.query(`
    ALTER TABLE orders
    MODIFY payment_type ENUM('balance', 'cod', 'transfer', 'doku', 'doku_va', 'doku_qris') NOT NULL DEFAULT 'balance'
  `);

  await db.query(`
    ALTER TABLE orders
    MODIFY status ENUM('pending', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'returned') NOT NULL DEFAULT 'pending'
  `);

  const orderColumns = [
    "ALTER TABLE orders ADD COLUMN payment_status ENUM('unpaid', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'unpaid' AFTER payment_type",
    "ALTER TABLE orders ADD COLUMN stock_deducted TINYINT(1) NOT NULL DEFAULT 0 AFTER payment_status",
    "ALTER TABLE orders ADD COLUMN idempotency_key VARCHAR(100) DEFAULT NULL AFTER order_number",
    "ALTER TABLE orders ADD COLUMN payment_reference VARCHAR(100) DEFAULT NULL AFTER stock_deducted",
    "ALTER TABLE orders ADD COLUMN payment_channel VARCHAR(100) DEFAULT NULL AFTER payment_reference",
    "ALTER TABLE orders ADD COLUMN payment_url TEXT DEFAULT NULL AFTER payment_channel",
    "ALTER TABLE orders ADD COLUMN paid_at DATETIME DEFAULT NULL AFTER payment_url",
    "ALTER TABLE orders ADD COLUMN destination_label VARCHAR(255) DEFAULT NULL AFTER destination_id",
    "ALTER TABLE orders ADD COLUMN tracking_number VARCHAR(100) DEFAULT NULL AFTER shipping_etd",
    "ALTER TABLE orders ADD COLUMN komerce_order_no VARCHAR(100) DEFAULT NULL AFTER tracking_number",
    "ALTER TABLE orders ADD COLUMN shipping_label_url TEXT DEFAULT NULL AFTER komerce_order_no",
    "ALTER TABLE orders ADD COLUMN shipped_at DATETIME DEFAULT NULL AFTER shipping_label_url",
    "ALTER TABLE orders ADD COLUMN platform_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 5.00 AFTER product_total",
    "ALTER TABLE orders ADD COLUMN platform_fee_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER platform_fee_percent",
    "ALTER TABLE orders ADD COLUMN seller_net_payout DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER platform_fee_amount",
    "ALTER TABLE orders ADD COLUMN return_shipping_cost DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER shipping_cost",
    "ALTER TABLE orders ADD COLUMN return_fee_charged TINYINT(1) NOT NULL DEFAULT 0 AFTER return_shipping_cost",
    "ALTER TABLE orders ADD COLUMN return_requested TINYINT(1) NOT NULL DEFAULT 0 AFTER return_fee_charged",
    "ALTER TABLE orders ADD COLUMN return_reason TEXT DEFAULT NULL AFTER return_requested",
    "ALTER TABLE orders ADD COLUMN returned_at DATETIME DEFAULT NULL AFTER return_reason",
    "ALTER TABLE orders ADD COLUMN cancel_requested TINYINT(1) NOT NULL DEFAULT 0 AFTER returned_at",
    "ALTER TABLE orders ADD COLUMN cancel_request_status ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none' AFTER cancel_requested",
    "ALTER TABLE orders ADD COLUMN cancel_reason TEXT DEFAULT NULL AFTER cancel_request_status",
    "ALTER TABLE orders ADD COLUMN cancel_admin_note TEXT DEFAULT NULL AFTER cancel_reason",
    "ALTER TABLE orders ADD COLUMN cancel_requested_at DATETIME DEFAULT NULL AFTER cancel_admin_note",
    "ALTER TABLE orders ADD COLUMN cancel_resolved_at DATETIME DEFAULT NULL AFTER cancel_requested_at",
    "ALTER TABLE orders ADD COLUMN cancelled_at DATETIME DEFAULT NULL AFTER cancel_resolved_at",
    "ALTER TABLE orders ADD COLUMN return_unboxing_video TEXT DEFAULT NULL AFTER return_reason",
    "ALTER TABLE orders ADD COLUMN return_status ENUM('none', 'requested', 'approved', 'rejected') NOT NULL DEFAULT 'none' AFTER return_unboxing_video",
    "ALTER TABLE orders ADD COLUMN appeal_status ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none' AFTER return_status",
    "ALTER TABLE orders ADD COLUMN appeal_reason TEXT DEFAULT NULL AFTER appeal_status",
    "ALTER TABLE orders ADD COLUMN appeal_resi_photo TEXT DEFAULT NULL AFTER appeal_reason",
    "ALTER TABLE orders ADD COLUMN appeal_item_photo TEXT DEFAULT NULL AFTER appeal_resi_photo",
    "ALTER TABLE orders ADD COLUMN appeal_packing_video TEXT DEFAULT NULL AFTER appeal_item_photo",
    "ALTER TABLE orders ADD COLUMN appeal_submitted_at DATETIME DEFAULT NULL AFTER appeal_packing_video",
    "ALTER TABLE orders ADD COLUMN appeal_admin_note TEXT DEFAULT NULL AFTER appeal_submitted_at",
    "ALTER TABLE orders ADD COLUMN appeal_resolved_at DATETIME DEFAULT NULL AFTER appeal_admin_note",
  ];
  for (const sql of orderColumns) {
    try {
      await db.query(sql);
      if (sql.includes("ADD COLUMN stock_deducted")) {
        await db.query(
          "UPDATE orders SET stock_deducted = 1 WHERE status != 'cancelled' AND (payment_status = 'paid' OR payment_type IN ('balance', 'cod'))",
        );
      }
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
    }
  }

  const orderIndexes = [
    "ALTER TABLE orders ADD INDEX idx_orders_payment_reference (payment_reference)",
    "ALTER TABLE orders ADD INDEX idx_orders_buyer_idempotency (buyer_id, idempotency_key)",
  ];
  for (const idxSql of orderIndexes) {
    try {
      await db.query(idxSql);
    } catch (e) {
      if (e.code !== "ER_DUP_KEYNAME") throw e;
    }
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_addresses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      label VARCHAR(60) NOT NULL DEFAULT 'Rumah',
      recipient_name VARCHAR(120) NOT NULL,
      recipient_phone VARCHAR(30) NOT NULL,
      province_id VARCHAR(32) DEFAULT NULL,
      province_name VARCHAR(120) DEFAULT NULL,
      city_id VARCHAR(32) DEFAULT NULL,
      city_name VARCHAR(120) DEFAULT NULL,
      district_id VARCHAR(32) DEFAULT NULL,
      district_name VARCHAR(120) DEFAULT NULL,
      destination_id VARCHAR(32) DEFAULT NULL,
      destination_label VARCHAR(255) DEFAULT NULL,
      address_detail TEXT NOT NULL,
      is_default TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_user_addresses_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS doku_payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      invoice_number VARCHAR(100) UNIQUE NOT NULL,
      buyer_id INT NOT NULL,
      order_ids TEXT NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      channel VARCHAR(30) NOT NULL DEFAULT 'all',
      payment_channel_name VARCHAR(100) DEFAULT NULL,
      token_id VARCHAR(150) DEFAULT NULL,
      payment_url TEXT DEFAULT NULL,
      status ENUM('pending', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'pending',
      expired_at DATETIME DEFAULT NULL,
      paid_at DATETIME DEFAULT NULL,
      doku_response LONGTEXT DEFAULT NULL,
      callback_payload LONGTEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_doku_buyer (buyer_id),
      INDEX idx_doku_status (status),
      FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  const [commissionRows] = await db.query(
    "SELECT `value` FROM settings WHERE `key` = 'marketplace_commission_rate' LIMIT 1",
  );
  if (!commissionRows.length) {
    await db.query(
      "INSERT IGNORE INTO settings (`key`, `value`) VALUES ('marketplace_commission_rate', '5')",
    );
  }
};

const ensureSellerWithdrawSchema = async () => {
  const userColumns = [
    "ALTER TABLE users ADD COLUMN bank_name VARCHAR(100) DEFAULT NULL AFTER store_origin_label",
    "ALTER TABLE users ADD COLUMN bank_account_number VARCHAR(50) DEFAULT NULL AFTER bank_name",
    "ALTER TABLE users ADD COLUMN bank_account_name VARCHAR(100) DEFAULT NULL AFTER bank_account_number",
    "ALTER TABLE users ADD COLUMN withdraw_pin VARCHAR(255) DEFAULT NULL AFTER bank_account_name",
  ];
  for (const sql of userColumns) {
    try {
      await db.query(sql);
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
    }
  }

  const [[btCol]] = await db.query(
    `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'balance_transactions' AND COLUMN_NAME = 'type'`,
  );
  if (btCol && String(btCol.DATA_TYPE).toLowerCase() === "enum") {
    await db.query(`
      ALTER TABLE balance_transactions
      MODIFY type ENUM('topup', 'purchase', 'payout', 'refund', 'adjustment', 'withdraw') NOT NULL
    `);
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS withdraw_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      bank_name VARCHAR(100) NOT NULL,
      bank_account_number VARCHAR(50) NOT NULL,
      bank_account_name VARCHAR(100) NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      admin_note TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_withdraw_user (user_id),
      INDEX idx_withdraw_status (status),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
};

const buildAuthResponse = (u) => {
  const token = jwt.sign(
    { id: u.id, username: u.username, name: u.name, role: u.role },
    JWT_SECRET,
    { expiresIn: "7d" },
  );
  return {
    success: true,
    token,
    data: {
      id: u.id,
      username: u.username,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      balance: parseFloat(u.balance),
      store_name: u.store_name,
      store_setup_complete: hasStoreSetup(u),
    },
  };
};

const paginate = (req) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
  return {
    page,
    limit,
    offset: (page - 1) * limit,
    search: (req.query.search || "").trim(),
  };
};

const paginationResponse = (data, page, limit, total) => ({
  success: true,
  data,
  pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
});

const slugify = (text = "") =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "produk";

const generateSku = (productId, variantId) =>
  `HSP-${String(productId).padStart(3, "0")}-${String(variantId).padStart(4, "0")}`;

const generateOrderNumber = () => {
  const d = new Date();
  const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `HS-${date}-${rand}`;
};

const resolveVariantSku = async (customSku, variantId, productId, conn) => {
  const trimmed = (customSku || "").trim();
  if (trimmed) {
    const [existing] = await conn.query(
      "SELECT id FROM product_variants WHERE sku = ? AND id != ?",
      [trimmed, variantId || 0],
    );
    if (existing.length) throw new Error(`SKU "${trimmed}" sudah digunakan.`);
    return trimmed;
  }
  return variantId ? generateSku(productId, variantId) : null;
};

const attachPricingTiers = async (variants, conn = db) => {
  for (const variant of variants) {
    const [tiers] = await conn.query(
      "SELECT id, min_qty, max_qty, price FROM pricing_tiers WHERE variant_id = ? ORDER BY min_qty",
      [variant.id],
    );
    variant.pricing_tiers = tiers;
  }
  return variants;
};

const normalizeProductVariants = (variants, productPrice, productWeight) => {
  const basePrice = parseFloat(productPrice) || 0;
  const baseWeight =
    productWeight !== undefined && productWeight !== ""
      ? parseFloat(productWeight)
      : null;
  const list = Array.isArray(variants) ? variants : [];

  const normalized = list
    .map((variant) => ({
      ...variant,
      model: (variant.model ?? "").trim(),
      variant_name: (variant.variant_name ?? "").trim(),
      price: parseFloat(variant.price) || basePrice,
      stock: parseInt(variant.stock, 10) || 0,
      weight:
        variant.weight !== undefined && variant.weight !== ""
          ? parseFloat(variant.weight)
          : baseWeight,
    }))
    .filter(
      (variant) =>
        variant.id ||
        variant.model ||
        variant.variant_name ||
        variant.price ||
        variant.stock ||
        variant.image ||
        variant.sku ||
        (variant.cost_price !== undefined && variant.cost_price !== ""),
    );

  if (!normalized.length) {
    return [
      {
        model: "",
        variant_name: "",
        stock: 0,
        price: basePrice,
        weight: baseWeight,
      },
    ];
  }

  return normalized;
};

const parseImages = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    return JSON.parse(val);
  } catch {
    return [];
  }
};

const getPlatformFeePercent = async (executor = db) => {
  try {
    const [rows] = await executor.query(
      "SELECT `key`, `value` FROM settings WHERE `key` IN ('marketplace_commission_rate', 'platform_fee_percent')",
    );
    const map = {};
    rows.forEach((r) => {
      map[r.key] = r.value;
    });
    const raw =
      map.marketplace_commission_rate ?? map.platform_fee_percent ?? "5";
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return 5;
    return Math.min(50, parsed);
  } catch {
    return 5;
  }
};

const recordBalance = async (
  conn,
  userId,
  type,
  amount,
  reference,
  note,
  { allowNegative = false } = {},
) => {
  const [users] = await conn.query(
    "SELECT balance FROM users WHERE id = ? FOR UPDATE",
    [userId],
  );
  if (!users.length) throw new Error("User tidak ditemukan.");
  const before = parseFloat(users[0].balance);
  const after = before + amount;
  if (!allowNegative && after < 0) throw new Error("Saldo tidak mencukupi.");
  await conn.query("UPDATE users SET balance = ? WHERE id = ?", [
    after,
    userId,
  ]);
  await conn.query(
    "INSERT INTO balance_transactions (user_id, type, amount, balance_before, balance_after, reference, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [userId, type, amount, before, after, reference, note],
  );
  return after;
};

const PHONE_PATTERNS = [
  /\b(?:\+62|62|0)\s*8[1-9]\d{7,10}\b/gi,
  /\b0\d{2,3}[\s\-]?\d{3,4}[\s\-]?\d{3,4}\b/g,
  /\b\d{3,4}[\s\-]\d{3,4}[\s\-]\d{3,4}\b/g,
  /(?:wa\.me|whatsapp|tel:|phone)/gi,
];

const sanitizeChatMessage = (text) => {
  const original = String(text || "").trim();
  if (!original)
    return { allowed: false, message: "Pesan tidak boleh kosong." };

  let filtered = original;
  let hasPhone = false;
  for (const pattern of PHONE_PATTERNS) {
    if (pattern.test(original)) hasPhone = true;
    filtered = filtered.replace(pattern, "[***]");
  }

  const digits = original.replace(/\D/g, "");
  if (
    digits.length >= 10 &&
    digits.length >= original.replace(/\s/g, "").length * 0.6
  ) {
    return {
      allowed: false,
      message:
        "Nomor telepon tidak diperbolehkan di chat. Silakan transaksi melalui website.",
    };
  }

  if (
    hasPhone &&
    filtered.replace(/\[(\*\*\*)\]/g, "").replace(/\s/g, "").length < 3
  ) {
    return {
      allowed: false,
      message:
        "Nomor telepon tidak diperbolehkan di chat. Silakan transaksi melalui website.",
    };
  }

  return {
    allowed: true,
    message: filtered,
    isFiltered: filtered !== original,
  };
};

const inflightOrders = new Map();
const inflightDokuCreates = new Map();
const inflightWithdraws = new Map();

const deductOrderStock = async (conn, order, referenceLabel = null) => {
  const [claim] = await conn.query(
    "UPDATE orders SET stock_deducted = 1 WHERE id = ? AND stock_deducted = 0",
    [order.id],
  );
  if (!claim.affectedRows) {
    return { deducted: false, already: true };
  }

  const [items] = await conn.query(
    "SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id ASC",
    [order.id],
  );
  const ref = referenceLabel || `Order ${order.order_number}`;
  for (const item of items) {
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    const [vRows] = await conn.query(
      "SELECT id, stock FROM product_variants WHERE id = ? FOR UPDATE",
      [item.variant_id],
    );
    const currentStock = vRows.length ? parseInt(vRows[0].stock, 10) || 0 : 0;
    if (currentStock < qty) {
      logger.warn("STOCK", "Insufficient stock when deducting paid order", {
        order_id: order.id,
        order_number: order.order_number,
        variant_id: item.variant_id,
        currentStock,
        requestedQty: qty,
      });
    }
    await conn.query(
      "UPDATE product_variants SET stock = GREATEST(0, stock - ?) WHERE id = ?",
      [qty, item.variant_id],
    );
    await conn.query(
      'INSERT INTO stock_logs (variant_id, type, quantity, reference, log_date) VALUES (?, "out", ?, ?, NOW())',
      [item.variant_id, qty, ref],
    );
    await conn.query(
      "UPDATE products SET sold_count = sold_count + ? WHERE id = ?",
      [qty, item.product_id],
    );
  }
  return { deducted: true };
};

const restockOrderStock = async (conn, order, referenceLabel) => {
  const [claim] = await conn.query(
    "UPDATE orders SET stock_deducted = 0 WHERE id = ? AND stock_deducted = 1",
    [order.id],
  );
  if (!claim.affectedRows) {
    return { restocked: false };
  }

  const [items] = await conn.query(
    "SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id ASC",
    [order.id],
  );
  for (const item of items) {
    const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
    await conn.query(
      "UPDATE product_variants SET stock = stock + ? WHERE id = ?",
      [qty, item.variant_id],
    );
    await conn.query(
      'INSERT INTO stock_logs (variant_id, type, quantity, reference, log_date) VALUES (?, "in", ?, ?, NOW())',
      [item.variant_id, qty, referenceLabel || `Restock ${order.order_number}`],
    );
    await conn.query(
      "UPDATE products SET sold_count = GREATEST(0, sold_count - ?) WHERE id = ?",
      [qty, item.product_id],
    );
  }
  return { restocked: true };
};

const isExpeditionCod = (order) => {
  if (order.payment_type !== "cod") return false;
  const courier = String(order.shipping_courier || "").trim().toUpperCase();
  return Boolean(courier && courier !== "COD");
};

const releaseSellerPayout = async (conn, order) => {
  if (order.seller_payout_status === "released") return;
  if (["cancelled", "returned"].includes(order.status)) return;

  // COD lokal tanpa ekspedisi (kurir toko / ketemuan langsung): uang sudah di tangan seller, tidak perlu payout dari sistem.
  // COD via ekspedisi Komerce (JNE/J&T/SiCepat): uang masuk ke akun Komerce platform, jadi dicairkan ke Saldo Seller saat delivered/completed.
  if (order.payment_type === "cod" && !isExpeditionCod(order)) {
    return;
  }

  if (
    String(order.payment_type || "").startsWith("doku") &&
    order.payment_status !== "paid"
  ) {
    return;
  }
  const gross = parseFloat(order.product_total) || 0;
  if (gross <= 0) return;

  const feePercent = await getPlatformFeePercent(conn);
  const feeAmount = Math.round(gross * (feePercent / 100));
  const netPayout = Math.max(0, gross - feeAmount);

  // Atomic conditional claim mencegah double payout saat race condition
  const [claim] = await conn.query(
    `UPDATE orders
     SET seller_payout_status = 'released',
         platform_fee_percent = ?,
         platform_fee_amount = ?,
         seller_net_payout = ?
     WHERE id = ? AND (seller_payout_status IS NULL OR seller_payout_status != 'released')`,
    [feePercent, feeAmount, netPayout, order.id],
  );
  if (!claim.affectedRows) return;

  const baseNote = isExpeditionCod(order)
    ? `Pencairan COD ekspedisi ${order.order_number}`
    : `Pencairan penjualan ${order.order_number}`;
  const note =
    feeAmount > 0
      ? `${baseNote} (Bruto Rp ${gross.toLocaleString("id-ID")} - Fee Platform ${feePercent}%: Rp ${feeAmount.toLocaleString("id-ID")})`
      : baseNote;

  if (netPayout > 0) {
    await recordBalance(
      conn,
      order.seller_id,
      "payout",
      netPayout,
      order.order_number,
      note,
    );
  }

  logger.info("PAYOUT", "Seller payout released with platform fee", {
    order_id: order.id,
    order_number: order.order_number,
    seller_id: order.seller_id,
    gross,
    feePercent,
    feeAmount,
    netPayout,
  });
};

const isReturnedStatus = (raw) => {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return false;
  return /RETURN|RTS|RETUR|DIKEMBALIKAN|GAGAL KIRIM|FAILED DELIVERY|UNDELIVERED/.test(s);
};

const isDeliveredStatus = (raw) => {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return false;
  if (isReturnedStatus(s)) return false;
  return /DELIVERED|TERKIRIM|SELESAI|DITERIMA/.test(s);
};

const isInTransitStatus = (raw) => {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return false;
  return /ON PROCESS|ON DELIVERY|PICKED|SHIPPED|DIKIRIM|IN TRANSIT|MANIFEST/.test(s);
};

const processOrderReturnInternal = async (
  orderId,
  {
    returnShippingCost = undefined,
    reason = "Barang dikembalikan (Return/RTS)",
    refundBuyer = true,
    source = "manual",
  } = {},
) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query(
      "SELECT * FROM orders WHERE id = ? FOR UPDATE",
      [orderId],
    );
    if (!orders.length) {
      await conn.rollback();
      return { ok: false, statusCode: 404, message: "Order tidak ditemukan." };
    }
    const order = orders[0];

    if (["cancelled", "returned"].includes(order.status) || order.return_fee_charged) {
      await conn.rollback();
      return {
        ok: false,
        skipped: true,
        statusCode: 400,
        message: "Pesanan ini sudah dibatalkan atau sudah diproses return sebelumnya.",
      };
    }

    if (!["processing", "shipped", "delivered", "completed"].includes(order.status)) {
      await conn.rollback();
      return {
        ok: false,
        statusCode: 400,
        message: "Return hanya dapat diproses untuk pesanan yang sedang diproses/dikirim.",
      };
    }

    const returnCost = Math.max(
      0,
      Math.round(
        returnShippingCost !== undefined && returnShippingCost !== "" && returnShippingCost !== null
          ? parseFloat(returnShippingCost) || 0
          : parseFloat(order.shipping_cost) || 0,
      ),
    );
    const cleanReason = String(reason || "Barang dikembalikan (Return/RTS)")
      .trim()
      .slice(0, 500);

    // Atomic claim agar biaya return tidak pernah terpotong 2 kali
    const [claim] = await conn.query(
      `UPDATE orders
       SET status = 'returned',
           return_shipping_cost = ?,
           return_fee_charged = 1,
           return_requested = 0,
           return_reason = ?,
           returned_at = NOW()
       WHERE id = ? AND return_fee_charged = 0`,
      [returnCost, cleanReason, order.id],
    );
    if (!claim.affectedRows) {
      await conn.rollback();
      return {
        ok: false,
        skipped: true,
        statusCode: 400,
        message: "Return pesanan ini sudah pernah diproses.",
      };
    }

    // 1. Kembalikan stok jika stok sudah terpotong
    if (order.stock_deducted) {
      await restockOrderStock(conn, order, `Return ${order.order_number}`);
    }

    // 2. Jika saldo penjualan sudah sempat dicairkan ke seller, tarik kembali net payout-nya
    if (order.seller_payout_status === "released") {
      const clawbackAmount =
        parseFloat(order.seller_net_payout) > 0
          ? parseFloat(order.seller_net_payout)
          : parseFloat(order.product_total) || 0;
      if (clawbackAmount > 0) {
        await recordBalance(
          conn,
          order.seller_id,
          "return_clawback",
          -clawbackAmount,
          order.order_number,
          `Pembatalan pencairan order return ${order.order_number}`,
          { allowNegative: true },
        );
      }
    }

    // 3. Bebankan biaya return/RTS otomatis ke saldo seller
    let sellerBalanceAfter = null;
    if (returnCost > 0) {
      sellerBalanceAfter = await recordBalance(
        conn,
        order.seller_id,
        "return_fee",
        -returnCost,
        order.order_number,
        `Biaya return/RTS order ${order.order_number} (${source}): ${cleanReason}`,
        { allowNegative: true },
      );
    }

    // 4. Jika pembeli sudah membayar (Saldo / DOKU lunas), kembalikan harga produk ke Saldo pembeli
    let buyerRefunded = 0;
    if (
      refundBuyer &&
      order.payment_type !== "cod" &&
      order.payment_status === "paid"
    ) {
      const refundAmt = parseFloat(order.product_total) || 0;
      if (refundAmt > 0) {
        await recordBalance(
          conn,
          order.buyer_id,
          "refund",
          refundAmt,
          order.order_number,
          `Pengembalian dana return order ${order.order_number}`,
        );
        buyerRefunded = refundAmt;
      }
    }

    await conn.commit();
    logger.info("ORDER", `Order auto/manual RETURNED & charged to seller (${source})`, {
      order_id: order.id,
      order_number: order.order_number,
      seller_id: order.seller_id,
      return_shipping_cost: returnCost,
      buyer_refunded: buyerRefunded,
      reason: cleanReason,
    });

    return {
      ok: true,
      data: {
        order_id: order.id,
        order_number: order.order_number,
        status: "returned",
        return_shipping_cost: returnCost,
        seller_balance: sellerBalanceAfter,
        buyer_refunded: buyerRefunded,
      },
    };
  } catch (e) {
    await conn.rollback();
    logger.error("ORDER", `processOrderReturnInternal failed (${source})`, {
      order_id: orderId,
      error: e.message,
    });
    throw e;
  } finally {
    conn.release();
  }
};

const markOrderDeliveredInternal = async (orderId, source = "auto") => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [locked] = await conn.query(
      "SELECT * FROM orders WHERE id = ? FOR UPDATE",
      [orderId],
    );
    if (locked.length && ["processing", "shipped"].includes(locked[0].status)) {
      if (locked[0].payment_type === "cod" && locked[0].payment_status !== "paid") {
        await conn.query(
          "UPDATE orders SET status = 'delivered', payment_status = 'paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = ?",
          [orderId],
        );
        locked[0].payment_status = "paid";
      } else {
        await conn.query(
          "UPDATE orders SET status = 'delivered' WHERE id = ?",
          [orderId],
        );
      }
      await releaseSellerPayout(conn, { ...locked[0], status: "delivered" });
      logger.info("SHIPPING", `Order auto-marked DELIVERED (${source})`, {
        order_id: orderId,
        order_number: locked[0].order_number,
      });
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    logger.error("SHIPPING", `markOrderDeliveredInternal failed (${source})`, {
      order_id: orderId,
      error: err.message,
    });
  } finally {
    conn.release();
  }
};

let syncingKomerceShipments = false;
const syncActiveKomerceShipments = async () => {
  if (syncingKomerceShipments || !komerceDeliveryService.isConfigured()) return;
  syncingKomerceShipments = true;
  try {
    const [activeOrders] = await db.query(
      `SELECT id, order_number, status, komerce_order_no, tracking_number, shipping_courier, shipping_cost
       FROM orders
       WHERE komerce_order_no IS NOT NULL
         AND status IN ('processing', 'shipped')
         AND return_fee_charged = 0
       ORDER BY id DESC
       LIMIT 25`,
    );
    for (const ord of activeOrders) {
      try {
        const detail = await komerceDeliveryService.getOrderDetail(ord.komerce_order_no);
        const kStatus = detail?.order_status || "";
        if (isReturnedStatus(kStatus)) {
          await processOrderReturnInternal(ord.id, {
            returnShippingCost: detail?.return_cost ?? ord.shipping_cost,
            reason: `Otomatis dari ekspedisi (${kStatus})`,
            refundBuyer: true,
            source: "komerce_auto_sync",
          });
        } else if (isDeliveredStatus(kStatus)) {
          await markOrderDeliveredInternal(ord.id, "komerce_auto_sync");
        } else if (ord.status === "processing" && isInTransitStatus(kStatus)) {
          await db.query(
            "UPDATE orders SET status = 'shipped', shipped_at = COALESCE(shipped_at, NOW()) WHERE id = ? AND status = 'processing'",
            [ord.id],
          );
        }
      } catch (err) {
        logger.warn("KOMERCE_DELIVERY", "Background sync skipped order", {
          order_id: ord.id,
          error: err.message,
        });
      }
    }
  } catch (err) {
    logger.error("KOMERCE_DELIVERY", "syncActiveKomerceShipments failed", {
      error: err.message,
    });
  } finally {
    syncingKomerceShipments = false;
  }
};

const autoGenerateShipmentForOrder = async (
  orderId,
  triggerSource = "auto",
  { force = false } = {},
) => {
  if (!komerceDeliveryService.isConfigured()) {
    logger.warn("KOMERCE_DELIVERY", "Skip auto-shipment: API key not configured", {
      orderId,
      triggerSource,
    });
    return { skipped: true, reason: "not_configured" };
  }

  try {
    const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
      orderId,
    ]);
    if (!orders.length) {
      return { skipped: true, reason: "order_not_found" };
    }
    const order = orders[0];

    if (!force && order.tracking_number && order.komerce_order_no) {
      return {
        skipped: true,
        reason: "already_generated",
        tracking_number: order.tracking_number,
        komerce_order_no: order.komerce_order_no,
        shipping_label_url: order.shipping_label_url,
      };
    }

    if (["cancelled", "completed"].includes(order.status)) {
      return { skipped: true, reason: "order_closed" };
    }

    const courierUpper = String(order.shipping_courier || "").toUpperCase();
    if (!courierUpper || courierUpper === "COD") {
      return { skipped: true, reason: "non_expedition_courier" };
    }

    const [sellers] = await db.query(
      "SELECT id, name, store_name, phone, email, store_address, store_origin_id, store_origin_label FROM users WHERE id = ?",
      [order.seller_id],
    );
    const seller = sellers[0] || {};

    const [items] = await db.query(
      `SELECT oi.*, COALESCE(p.weight, 500) AS weight
       FROM order_items oi
       LEFT JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [order.id],
    );

    const shipment = await komerceDeliveryService.createAutomaticShipment({
      order,
      seller,
      items,
      uploadDir,
    });

    await db.query(
      `UPDATE orders
       SET komerce_order_no = COALESCE(?, komerce_order_no),
           tracking_number = COALESCE(?, tracking_number),
           shipping_label_url = COALESCE(?, shipping_label_url),
           status = CASE WHEN status = 'pending' AND payment_status = 'paid' THEN 'processing' ELSE status END
       WHERE id = ?`,
      [
        shipment.komerce_order_no,
        shipment.tracking_number,
        shipment.shipping_label_url,
        order.id,
      ],
    );

    logger.info("KOMERCE_DELIVERY", `Auto shipment finished (${triggerSource})`, {
      order_id: order.id,
      order_number: order.order_number,
      komerce_order_no: shipment.komerce_order_no,
      tracking_number: shipment.tracking_number,
      shipping_label_url: shipment.shipping_label_url,
      sandbox_fallback: shipment.sandbox_fallback,
    });

    return {
      skipped: false,
      ...shipment,
    };
  } catch (err) {
    logger.error("KOMERCE_DELIVERY", `Auto shipment failed (${triggerSource})`, {
      orderId,
      error: err.message,
    });
    if (force) throw err;
    return { skipped: false, error: err.message };
  }
};

const syncDokuPaymentStatus = async ({
  invoiceNumber,
  rawStatus,
  channelName = null,
  payload = null,
  source = "callback",
}) => {
  const normalized = dokuService.normalizeDokuStatus(rawStatus);
  let transitionedToPaid = false;
  let paidOrderIds = [];
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [payments] = await conn.query(
      "SELECT * FROM doku_payments WHERE invoice_number = ? FOR UPDATE",
      [invoiceNumber],
    );
    if (!payments.length) {
      await conn.rollback();
      logger.warn("DOKU", `Payment invoice not found (${source})`, {
        invoiceNumber,
        rawStatus,
      });
      return { found: false, status: normalized };
    }

    const payment = payments[0];
    let orderIds = [];
    try {
      orderIds = JSON.parse(payment.order_ids || "[]");
    } catch {
      orderIds = [];
    }

    if (payment.status === "paid" && normalized !== "paid") {
      await conn.commit();
      logger.warn("DOKU", `Ignoring downgrade from paid to ${normalized}`, {
        invoiceNumber,
        source,
      });
      return { found: true, status: "paid", order_ids: orderIds, skipped: true };
    }

    const payloadJson = payload ? JSON.stringify(payload) : payment.callback_payload;

    if (normalized === "paid") {
      // Validasi nominal dari payload DOKU jika tersedia agar tidak ada mismatch
      const payloadAmount = parseFloat(payload?.order?.amount);
      if (
        Number.isFinite(payloadAmount) &&
        payloadAmount > 0 &&
        Math.abs(payloadAmount - parseFloat(payment.amount)) > 1
      ) {
        await conn.rollback();
        logger.error("DOKU", `Amount mismatch on ${source}`, {
          invoiceNumber,
          expected: parseFloat(payment.amount),
          received: payloadAmount,
        });
        throw new Error("Nominal pembayaran DOKU tidak sesuai dengan tagihan.");
      }

      if (payment.status !== "paid") {
        await conn.query(
          `UPDATE doku_payments
           SET status = 'paid',
               payment_channel_name = COALESCE(?, payment_channel_name),
               paid_at = COALESCE(paid_at, NOW()),
               callback_payload = ?
           WHERE id = ?`,
          [channelName, payloadJson, payment.id],
        );

        if (orderIds.length) {
          const [lockedOrders] = await conn.query(
            "SELECT * FROM orders WHERE id IN (?) FOR UPDATE",
            [orderIds],
          );
          for (const ord of lockedOrders) {
            await conn.query(
              `UPDATE orders
               SET payment_status = 'paid',
                   payment_channel = COALESCE(?, payment_channel),
                   paid_at = COALESCE(paid_at, NOW()),
                   status = CASE WHEN status = 'pending' THEN 'processing' ELSE status END
               WHERE id = ?`,
              [channelName, ord.id],
            );
            // Potong stok TEPAT saat pembayaran masuk (idempotent via stock_deducted = 0)
            await deductOrderStock(
              conn,
              ord,
              `DOKU PAID ${ord.order_number}`,
            );
          }
        }

        logger.info("DOKU", `Order updated to PAID & stock deducted (${source})`, {
          invoiceNumber,
          orderIds,
          channelName,
        });
        transitionedToPaid = true;
        paidOrderIds = [...orderIds];
      }
    } else if (normalized === "failed" || normalized === "expired") {
      await conn.query(
        `UPDATE doku_payments
         SET status = ?,
             payment_channel_name = COALESCE(?, payment_channel_name),
             callback_payload = ?
         WHERE id = ?`,
        [normalized, channelName, payloadJson, payment.id],
      );

      if (orderIds.length) {
        const [orders] = await conn.query(
          "SELECT * FROM orders WHERE id IN (?) FOR UPDATE",
          [orderIds],
        );
        for (const order of orders) {
          if (order.payment_status === "paid") continue;
          // Hanya restock jika stok memang pernah terpotong (stock_deducted = 1)
          if (order.stock_deducted) {
            await restockOrderStock(
              conn,
              order,
              `DOKU ${normalized.toUpperCase()} ${order.order_number}`,
            );
          }
          await conn.query(
            `UPDATE orders
             SET payment_status = ?,
                 status = CASE WHEN status = 'pending' THEN 'cancelled' ELSE status END
             WHERE id = ?`,
            [normalized, order.id],
          );
        }
      }

      logger.info("DOKU", `Order updated to ${normalized.toUpperCase()} (${source})`, {
        invoiceNumber,
        orderIds,
      });
    } else {
      await conn.query(
        "UPDATE doku_payments SET callback_payload = COALESCE(?, callback_payload) WHERE id = ?",
        [payloadJson, payment.id],
      );
    }

    await conn.commit();

    if (transitionedToPaid && paidOrderIds.length) {
      for (const oid of paidOrderIds) {
        await autoGenerateShipmentForOrder(oid, `doku_${source}`);
      }
    }

    return {
      found: true,
      status: normalized,
      order_ids: orderIds,
      channel: channelName || payment.payment_channel_name,
    };
  } catch (err) {
    await conn.rollback();
    logger.error("DOKU", `Failed syncing payment status (${source})`, {
      invoiceNumber,
      rawStatus,
      error: err.message,
    });
    throw err;
  } finally {
    conn.release();
  }
};

// ============ AUTH ============

app.post("/api/auth/register", async (req, res) => {
  try {
    const { username, password, name, email, phone } = req.body;
    if (!username || !password || !name || !email || !phone) {
      return res.status(400).json({
        success: false,
        message: "Username, password, nama, email, dan nomor WA wajib diisi.",
      });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Format email tidak valid." });
    }
    const waNumber = formatWaNumber(phone);
    if (!waNumber || waNumber.length < 10) {
      return res.status(400).json({
        success: false,
        message: "Format nomor WhatsApp tidak valid.",
      });
    }
    const localZero = waNumber.replace(/^62/, "0");
    const [existing] = await db.query(
      "SELECT id FROM users WHERE username = ? OR LOWER(email) = LOWER(?) OR phone = ? OR phone = ? OR phone = ?",
      [username, email.trim(), phone.trim(), waNumber, localZero],
    );
    if (existing.length)
      return res.status(400).json({
        success: false,
        message: "Username, email, atau nomor telepon sudah digunakan.",
      });

    const normalizedEmail = email.trim().toLowerCase();
    const hash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
      "INSERT INTO users (username, password, name, email, phone, role, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [username, hash, name, normalizedEmail, localZero, "pembeli", 0],
    );

    const otpRes = await createAndSendOtp(result.insertId, normalizedEmail, name);

    res.status(201).json({
      success: true,
      requires_otp: true,
      message: otpRes.success
        ? `Kode verifikasi telah dikirim ke email ${maskEmail(normalizedEmail)}.`
        : "Akun dibuat, namun pengiriman email OTP gagal. Coba klik Kirim Ulang Kode.",
      data: {
        id: result.insertId,
        username,
        email_hint: maskEmail(normalizedEmail),
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: "Gagal registrasi." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const rawIdentifier = String(
      req.body.identifier ||
        req.body.email ||
        req.body.phone ||
        req.body.username ||
        "",
    ).trim();
    const { password } = req.body;
    if (!rawIdentifier || !password) {
      return res.status(400).json({
        success: false,
        message: "Email atau nomor telepon dan password wajib diisi.",
      });
    }

    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier);
    const digitsOnly = rawIdentifier.replace(/\D/g, "");
    const isPhone = !isEmail && /^[+\d\s().-]+$/.test(rawIdentifier) && digitsOnly.length >= 9;

    if (!isEmail && !isPhone) {
      return res.status(400).json({
        success: false,
        message: "Masukkan format Email atau Nomor Telepon yang valid.",
      });
    }

    let users = [];
    if (isEmail) {
      const [rows] = await db.query(
        "SELECT * FROM users WHERE LOWER(TRIM(email)) = LOWER(?) AND is_active = 1 LIMIT 1",
        [rawIdentifier],
      );
      users = rows;
    } else {
      const waNumber = formatWaNumber(rawIdentifier);
      const localZero = waNumber ? waNumber.replace(/^62/, "0") : digitsOnly;
      const [rows] = await db.query(
        `SELECT * FROM users
         WHERE is_active = 1 AND (
           REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(phone, ''), ' ', ''), '-', ''), '+', ''), '.', '') IN (?, ?, ?)
         )
         LIMIT 1`,
        [digitsOnly, waNumber || digitsOnly, localZero],
      );
      users = rows;
    }

    if (!users.length) {
      return res.status(400).json({
        success: false,
        message: "Email / nomor telepon atau password salah.",
      });
    }

    const u = users[0];
    const normalizedHash = String(u.password || "").replace(/^\$2y\$/, "$2a$");
    const passwordValid = await bcrypt.compare(String(password), normalizedHash);
    if (!passwordValid) {
      return res.status(400).json({
        success: false,
        message: "Email / nomor telepon atau password salah.",
      });
    }

    if (!u.email_verified) {
      return res.status(400).json({
        success: false,
        requires_otp: true,
        message: "Akun belum diverifikasi. Silakan masukkan kode OTP dari email Anda.",
        data: { username: u.username, email_hint: maskEmail(u.email) },
      });
    }
    res.json(buildAuthResponse(u));
  } catch (e) {
    console.error("[LOGIN ERROR]", e);
    res
      .status(500)
      .json({ success: false, message: "Gagal login. Silakan coba lagi." });
  }
});

app.post("/api/auth/verify-otp", async (req, res) => {
  try {
    const { username, code } = req.body;
    if (!username || !code)
      return res
        .status(400)
        .json({ success: false, message: "Username dan kode OTP wajib." });
    const [users] = await db.query(
      "SELECT * FROM users WHERE username = ? AND is_active = 1",
      [username],
    );
    if (!users.length)
      return res
        .status(400)
        .json({ success: false, message: "User tidak ditemukan." });
    const u = users[0];
    const otpCode = String(code).replace(/\D/g, "").trim();
    if (otpCode.length !== 6) {
      return res
        .status(400)
        .json({ success: false, message: "Kode OTP harus 6 digit." });
    }
    const [otps] = await db.query(
      `SELECT * FROM otp_codes
       WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1`,
      [u.id, otpCode],
    );
    if (!otps.length) {
      return res.status(400).json({
        success: false,
        message: "Kode OTP tidak valid atau sudah kadaluarsa.",
      });
    }
    await db.query("UPDATE otp_codes SET used = 1 WHERE id = ?", [otps[0].id]);
    await db.query("UPDATE users SET email_verified = 1 WHERE id = ?", [u.id]);
    u.email_verified = 1;
    res.json({
      ...buildAuthResponse(u),
      message: "Akun berhasil diverifikasi.",
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: "Gagal verifikasi OTP." });
  }
});

app.post("/api/auth/resend-otp", async (req, res) => {
  try {
    const { username } = req.body;
    if (!username)
      return res
        .status(400)
        .json({ success: false, message: "Username wajib diisi." });
    const [users] = await db.query(
      "SELECT * FROM users WHERE username = ? AND is_active = 1",
      [username],
    );
    if (!users.length)
      return res
        .status(400)
        .json({ success: false, message: "User tidak ditemukan." });
    const u = users[0];
    if (u.email_verified) {
      return res
        .status(400)
        .json({ success: false, message: "Akun sudah diverifikasi." });
    }
    if (!u.email)
      return res
        .status(400)
        .json({ success: false, message: "Akun belum memiliki alamat email." });

    const otpRes = await createAndSendOtp(u.id, u.email, u.name);
    if (!otpRes.success) {
      return res.status(502).json({
        success: false,
        message: "Gagal mengirim email OTP. Silakan coba beberapa saat lagi.",
      });
    }
    res.json({
      success: true,
      message: `Kode verifikasi baru telah dikirim ke email ${maskEmail(u.email)}.`,
      data: { email_hint: maskEmail(u.email) },
    });
  } catch (e) {
    res.status(500).json({
      success: false,
      message: "Gagal mengirim ulang kode verifikasi.",
    });
  }
});

const createAndSendResetOtp = async (userId, email, name) => {
  const code = generateOtp();

  await db.query(
    "UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0",
    [userId],
  );

  await db.query(
    "INSERT INTO password_resets (user_id, code, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))",
    [userId, code],
  );

  const result = await sendEmail({
    to: email,
    subject: `${code} adalah kode reset password Happy Shopping Anda`,
    text: `Halo ${name || "Pengguna"},\n\nKode OTP reset password Happy Shopping Anda adalah: ${code}\n\nKode berlaku 10 menit. Jika Anda tidak meminta reset password, abaikan email ini.`,
    html: buildOtpEmailHtml({
      title: "Reset Password Akun",
      greeting: `Halo${name ? ` ${name}` : ""},`,
      intro: "Kami menerima permintaan untuk mengatur ulang password akun Happy Shopping Anda. Gunakan kode OTP berikut:",
      code,
    }),
  });

  if (!result.success) {
    console.error("[RESET OTP EMAIL GAGAL]", result);
  }

  return result;
};

const findActiveUserForReset = async (executor, rawInput) => {
  const input = String(rawInput || "").trim();
  if (!input) return { error: "Nomor WhatsApp atau email wajib diisi." };

  if (input.includes("@")) {
    const [users] = await executor.query(
      "SELECT id, username, name, email, phone, is_active FROM users WHERE LOWER(email) = LOWER(?) AND is_active = 1 LIMIT 2",
      [input],
    );
    return { users };
  }

  const digitsOnly = input.replace(/\D/g, "");
  const waNumber = formatWaNumber(input);
  if (!waNumber || waNumber.length < 10) {
    return { error: "Format nomor WhatsApp atau email tidak valid." };
  }

  const [users] = await executor.query(
    "SELECT id, username, name, email, phone, is_active FROM users WHERE (phone = ? OR phone = ? OR phone = ? OR phone = ?) AND is_active = 1 LIMIT 2",
    [input, digitsOnly, waNumber, waNumber.replace(/^62/, "0")],
  );
  return { users };
};

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const rawInput = String(
      req.body?.phone || req.body?.email || req.body?.identifier || "",
    ).trim();
    const lookup = await findActiveUserForReset(db, rawInput);
    if (lookup.error) {
      return res.status(400).json({ success: false, message: lookup.error });
    }

    const users = lookup.users || [];
    if (!users.length || users.length > 1 || !users[0].email) {
      return res.json({
        success: true,
        message:
          "Jika akun terdaftar, kode reset password telah dikirim ke email Anda.",
      });
    }

    const u = users[0];
    await createAndSendResetOtp(u.id, u.email, u.name);

    res.json({
      success: true,
      message: `Kode reset password telah dikirim ke email ${maskEmail(u.email)}.`,
      data: { email_hint: maskEmail(u.email) },
    });
  } catch (e) {
    console.error("[FORGOT PASSWORD ERROR]", e);
    res.status(500).json({
      success: false,
      message: "Gagal memproses permintaan reset password.",
    });
  }
});

app.post("/api/auth/verify-reset-otp", async (req, res) => {
  try {
    const rawInput = String(
      req.body?.phone || req.body?.email || req.body?.identifier || "",
    ).trim();
    const { code } = req.body;
    if (!rawInput || !code)
      return res
        .status(400)
        .json({ success: false, message: "Nomor/email dan kode wajib diisi." });

    const otpCode = String(code).replace(/\D/g, "").trim();
    if (otpCode.length !== 6)
      return res
        .status(400)
        .json({ success: false, message: "Kode harus 6 digit." });

    const lookup = await findActiveUserForReset(db, rawInput);
    const users = lookup.users || [];
    if (lookup.error || !users.length || users.length > 1)
      return res
        .status(400)
        .json({ success: false, message: "Kode tidak valid." });

    const [rows] = await db.query(
      `SELECT id FROM password_resets
       WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1`,
      [users[0].id, otpCode],
    );

    if (!rows.length)
      return res
        .status(400)
        .json({ success: false, message: "Kode tidak valid atau kadaluarsa." });

    res.json({ success: true, message: "Kode valid." });
  } catch (e) {
    res.status(500).json({ success: false, message: "Gagal verifikasi kode." });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const rawInput = String(
      req.body?.phone || req.body?.email || req.body?.identifier || "",
    ).trim();
    const { code, new_password } = req.body;
    if (!rawInput || !code || !new_password) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: "Nomor/email, kode, dan password baru wajib diisi.",
      });
    }
    if (String(new_password).length < 6) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message: "Password baru minimal 6 karakter.",
      });
    }

    const otpCode = String(code).replace(/\D/g, "").trim();
    if (otpCode.length !== 6) {
      await conn.rollback();
      return res
        .status(400)
        .json({ success: false, message: "Kode harus 6 digit." });
    }

    const lookup = await findActiveUserForReset(conn, rawInput);
    const users = lookup.users || [];
    if (lookup.error || !users.length || users.length > 1) {
      await conn.rollback();
      return res
        .status(400)
        .json({ success: false, message: "Kode tidak valid." });
    }

    const userId = users[0].id;

    const [rows] = await conn.query(
      `SELECT id FROM password_resets
       WHERE user_id = ? AND code = ? AND used = 0 AND expires_at > NOW()
       ORDER BY id DESC LIMIT 1 FOR UPDATE`,
      [userId, otpCode],
    );

    if (!rows.length) {
      await conn.rollback();
      return res
        .status(400)
        .json({ success: false, message: "Kode tidak valid atau kadaluarsa." });
    }

    const hash = await bcrypt.hash(String(new_password), 10);
    await conn.query("UPDATE users SET password = ? WHERE id = ?", [
      hash,
      userId,
    ]);
    await conn.query("UPDATE password_resets SET used = 1 WHERE id = ?", [
      rows[0].id,
    ]);

    await conn.commit();
    res.json({
      success: true,
      message: "Password berhasil direset. Silakan login dengan password baru.",
    });
  } catch (e) {
    await conn.rollback();
    console.error("[RESET PASSWORD ERROR]", e);
    res.status(500).json({ success: false, message: "Gagal reset password." });
  } finally {
    conn.release();
  }
});

app.get("/api/auth/profile", authenticateToken, async (req, res) => {
  try {
    const [users] = await db.query(
      "SELECT id, username, name, email, phone, role, balance, store_name, store_description, store_address, store_origin_id, store_origin_label, avatar, created_at FROM users WHERE id = ?",
      [req.user.id],
    );
    if (!users.length)
      return res
        .status(404)
        .json({ success: false, message: "User tidak ditemukan." });
    const u = users[0];
    u.balance = parseFloat(u.balance);
    u.store_setup_complete = hasStoreSetup(u);
    res.json({ success: true, data: u });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil profil." });
  }
});

app.put("/api/auth/profile", authenticateToken, async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      store_name,
      store_description,
      store_address,
      store_origin_id,
      store_origin_label,
    } = req.body;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res
        .status(400)
        .json({ success: false, message: "Format email tidak valid." });
    }
    if (store_origin_id !== undefined || store_address !== undefined) {
      if (!store_address?.trim() || !store_origin_id) {
        return res.status(400).json({
          success: false,
          message: "Alamat toko dan lokasi pengiriman wajib diisi.",
        });
      }
    }
    const [current] = await db.query("SELECT email FROM users WHERE id = ?", [
      req.user.id,
    ]);
    const finalEmail = email || current[0]?.email;
    await db.query(
      "UPDATE users SET name=?, email=?, phone=?, store_name=?, store_description=?, store_address=?, store_origin_id=?, store_origin_label=? WHERE id=?",
      [
        name,
        finalEmail,
        phone,
        store_name,
        store_description,
        store_address,
        store_origin_id || null,
        store_origin_label || null,
        req.user.id,
      ],
    );
    res.json({ success: true, message: "Profil diperbarui." });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal memperbarui profil." });
  }
});

// ============ UPLOAD ============

app.post(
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

app.post(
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

app.post("/api/upload/video", authenticateToken, (req, res) => {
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

// ============ BANNERS (PUBLIC + ADMIN) ============

app.get("/api/banners", async (req, res) => {
  try {
    const activeOnly = req.query.all !== "1";
    const [rows] = await db.query(
      `SELECT * FROM banners ${activeOnly ? "WHERE is_active = 1" : ""} ORDER BY sort_order ASC, id DESC`,
    );
    res.json({ success: true, data: rows });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil banner." });
  }
});

app.post(
  "/api/banners",
  authenticateToken,
  authorizeRoles("admin"),
  upload.single("image"),
  async (req, res) => {
    try {
      const { title, subtitle, link_url, sort_order, is_active } = req.body;
      const image = req.file
        ? `/uploads-happy-shopping/${req.file.filename}`
        : req.body.image;
      if (!title || !image)
        return res
          .status(400)
          .json({ success: false, message: "Title dan gambar wajib." });
      const [r] = await db.query(
        "INSERT INTO banners (title, subtitle, image, link_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)",
        [
          title,
          subtitle || null,
          image,
          link_url || null,
          parseInt(sort_order) || 0,
          is_active === "0" ? 0 : 1,
        ],
      );
      res.status(201).json({ success: true, data: { id: r.insertId } });
    } catch (e) {
      res
        .status(500)
        .json({ success: false, message: "Gagal membuat banner." });
    }
  },
);

app.put(
  "/api/banners/:id",
  authenticateToken,
  authorizeRoles("admin"),
  upload.single("image"),
  async (req, res) => {
    try {
      const { title, subtitle, link_url, sort_order, is_active } = req.body;
      const image = req.file
        ? `/uploads-happy-shopping/${req.file.filename}`
        : req.body.image;
      await db.query(
        "UPDATE banners SET title=?, subtitle=?, image=COALESCE(?, image), link_url=?, sort_order=?, is_active=? WHERE id=?",
        [
          title,
          subtitle,
          image,
          link_url,
          parseInt(sort_order) || 0,
          is_active === "0" ? 0 : 1,
          req.params.id,
        ],
      );
      res.json({ success: true, message: "Banner diperbarui." });
    } catch (e) {
      res
        .status(500)
        .json({ success: false, message: "Gagal memperbarui banner." });
    }
  },
);

app.delete(
  "/api/banners/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    await db.query("DELETE FROM banners WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: "Banner dihapus." });
  },
);

// ============ CATEGORIES ============

app.get("/api/categories", async (req, res) => {
  const [rows] = await db.query(
    "SELECT * FROM categories WHERE is_active = 1 ORDER BY name",
  );
  res.json({ success: true, data: rows });
});

app.get(
  "/api/admin/categories",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    let q = "SELECT * FROM categories WHERE 1=1";
    let cq = "SELECT COUNT(*) as total FROM categories WHERE 1=1";
    const p = [];
    if (search) {
      q += " AND name LIKE ?";
      cq += " AND name LIKE ?";
      p.push(`%${search}%`);
    }
    q += " ORDER BY name LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

app.post(
  "/api/admin/categories",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { name, icon } = req.body;
    const slug = slugify(name);
    await db.query(
      "INSERT INTO categories (name, slug, icon) VALUES (?, ?, ?)",
      [name, slug, icon],
    );
    res.status(201).json({ success: true, message: "Kategori ditambahkan." });
  },
);

app.put(
  "/api/admin/categories/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { name, icon, is_active } = req.body;
    await db.query(
      "UPDATE categories SET name=?, slug=?, icon=?, is_active=? WHERE id=?",
      [name, slugify(name), icon, is_active ? 1 : 0, req.params.id],
    );
    res.json({ success: true, message: "Kategori diperbarui." });
  },
);

app.delete(
  "/api/admin/categories/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    await db.query("DELETE FROM categories WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: "Kategori dihapus." });
  },
);

// ============ PRODUCTS (PUBLIC) ============

app.get("/api/products", async (req, res) => {
  try {
    const { page, limit, offset, search } = paginate(req);
    const { category_id, seller_id, sort = "newest" } = req.query;
    let q = `SELECT p.*, u.store_name as seller_name, c.name as category_name
      FROM products p JOIN users u ON p.seller_id = u.id LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.status = 'active' AND u.is_active = 1`;
    let cq = `SELECT COUNT(*) as total FROM products p JOIN users u ON p.seller_id = u.id WHERE p.status = 'active' AND u.is_active = 1`;
    const p = [];
    if (search) {
      q += " AND (p.name LIKE ? OR u.store_name LIKE ?)";
      cq += " AND (p.name LIKE ? OR u.store_name LIKE ?)";
      p.push(`%${search}%`, `%${search}%`);
    }
    if (category_id) {
      q += " AND p.category_id = ?";
      cq += " AND p.category_id = ?";
      p.push(category_id);
    }
    if (seller_id) {
      q += " AND p.seller_id = ?";
      cq += " AND p.seller_id = ?";
      p.push(seller_id);
    }
    const sortMap = {
      newest: "p.created_at DESC",
      price_asc: "p.price ASC",
      price_desc: "p.price DESC",
      popular: "p.sold_count DESC",
    };
    q += ` ORDER BY ${sortMap[sort] || sortMap.newest} LIMIT ? OFFSET ?`;
    const [rows] = await db.query(q, [...p, limit, offset]);
    rows.forEach((r) => {
      r.images = parseImages(r.images);
    });
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil produk." });
  }
});

app.get("/api/products/:id", async (req, res) => {
  try {
    const [products] = await db.query(
      `SELECT p.*, u.store_name as seller_name, u.id as seller_user_id, c.name as category_name
       FROM products p JOIN users u ON p.seller_id = u.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?`,
      [req.params.id],
    );
    if (!products.length)
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan." });
    const product = products[0];
    product.images = parseImages(product.images);
    const [variants] = await db.query(
      "SELECT * FROM product_variants WHERE product_id = ?",
      [product.id],
    );
    await attachPricingTiers(variants);
    product.variants = variants;
    product.models = [...new Set(variants.map((v) => v.model))];
    res.json({ success: true, data: product });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil detail produk." });
  }
});

// ============ SELLER / ADMIN PRODUCTS ============

const saveProduct = async (req, res, isUpdate = false) => {
  const updating = isUpdate === true;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const {
      name,
      description,
      price,
      weight,
      category_id,
      status,
      variants,
      images,
    } = req.body;
    const rawVariants =
      typeof variants === "string" ? JSON.parse(variants) : variants;
    const parsedImages =
      typeof images === "string" ? JSON.parse(images) : images || [];
    const parsedVariants = normalizeProductVariants(rawVariants, price, weight);

    if (!name?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Nama produk wajib." });
    }
    if (
      !parseFloat(price) &&
      !parsedVariants.some((variant) => parseFloat(variant.price) > 0)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Harga produk wajib." });
    }

    if (!updating && req.user.role !== "admin") {
      const [seller] = await conn.query(
        "SELECT store_address, store_origin_id FROM users WHERE id = ?",
        [req.user.id],
      );
      if (
        !seller.length ||
        !seller[0].store_address ||
        !seller[0].store_origin_id
      ) {
        return res.status(400).json({
          success: false,
          message: "Lengkapi alamat toko di Pengaturan Toko terlebih dahulu.",
          code: "STORE_SETUP_REQUIRED",
        });
      }
    }

    const sellerId =
      req.user.role === "admin" && req.body.seller_id
        ? req.body.seller_id
        : req.user.id;
    const slug = slugify(name);
    let productId = req.params.id;

    if (updating) {
      const [existing] = await conn.query(
        "SELECT seller_id FROM products WHERE id = ?",
        [productId],
      );
      if (!existing.length)
        return res
          .status(404)
          .json({ success: false, message: "Produk tidak ditemukan." });
      if (req.user.role !== "admin" && existing[0].seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Bukan produk Anda." });
      }
      await conn.query(
        "UPDATE products SET name=?, slug=?, description=?, price=?, weight=?, category_id=?, status=?, images=? WHERE id=?",
        [
          name,
          slug,
          description,
          parseFloat(price) || 0,
          parseFloat(weight) || 100,
          category_id || null,
          status || "active",
          JSON.stringify(parsedImages),
          productId,
        ],
      );
    } else {
      const [r] = await conn.query(
        "INSERT INTO products (seller_id, category_id, name, slug, description, price, weight, images, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          sellerId,
          category_id || null,
          name,
          slug,
          description,
          parseFloat(price) || 0,
          parseFloat(weight) || 100,
          JSON.stringify(parsedImages),
          status || "active",
        ],
      );
      productId = r.insertId;
    }

    const [existingVariants] = await conn.query(
      "SELECT id FROM product_variants WHERE product_id = ?",
      [productId],
    );
    const inputIds = parsedVariants.map((v) => v.id).filter(Boolean);
    const toDelete = existingVariants
      .map((v) => v.id)
      .filter((id) => !inputIds.includes(id));
    if (toDelete.length)
      await conn.query("DELETE FROM product_variants WHERE id IN (?)", [
        toDelete,
      ]);

    for (const variant of parsedVariants) {
      const vPrice = parseFloat(variant.price) || parseFloat(price) || 0;
      const costPrice =
        variant.cost_price !== undefined && variant.cost_price !== ""
          ? parseFloat(variant.cost_price)
          : null;
      const stock = parseInt(variant.stock) || 0;

      if (variant.id) {
        const sku = await resolveVariantSku(
          variant.sku,
          variant.id,
          productId,
          conn,
        );
        await conn.query(
          "UPDATE product_variants SET sku=?, model=?, variant_name=?, stock=?, price=?, cost_price=?, image=?, weight=? WHERE id=?",
          [
            sku,
            variant.model || "",
            variant.variant_name || "",
            stock,
            vPrice,
            costPrice,
            variant.image || null,
            variant.weight || null,
            variant.id,
          ],
        );
        await conn.query("DELETE FROM pricing_tiers WHERE variant_id = ?", [
          variant.id,
        ]);
        if (variant.pricing_tiers?.length) {
          for (const tier of variant.pricing_tiers) {
            await conn.query(
              "INSERT INTO pricing_tiers (variant_id, min_qty, max_qty, price) VALUES (?, ?, ?, ?)",
              [
                variant.id,
                tier.min_qty || 1,
                tier.max_qty || 999999,
                tier.price,
              ],
            );
          }
        }
      } else {
        const [vr] = await conn.query(
          "INSERT INTO product_variants (product_id, model, variant_name, stock, price, cost_price, image, weight) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [
            productId,
            variant.model || "",
            variant.variant_name || "",
            stock,
            vPrice,
            costPrice,
            variant.image || null,
            variant.weight || null,
          ],
        );
        const variantId = vr.insertId;
        const sku = await resolveVariantSku(
          variant.sku,
          variantId,
          productId,
          conn,
        );
        await conn.query("UPDATE product_variants SET sku = ? WHERE id = ?", [
          sku || generateSku(productId, variantId),
          variantId,
        ]);
        if (stock > 0) {
          await conn.query(
            'INSERT INTO stock_logs (variant_id, type, quantity, reference, log_date) VALUES (?, "in", ?, "Initial Stock", NOW())',
            [variantId, stock],
          );
        }
      }
    }

    await conn.commit();
    res.json({
      success: true,
      message: updating ? "Produk diperbarui." : "Produk ditambahkan.",
      data: { id: productId },
    });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({
      success: false,
      message: e.message || "Gagal menyimpan produk.",
    });
  } finally {
    conn.release();
  }
};

app.get(
  "/api/seller/products",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    const sellerId =
      req.user.role === "admin" && req.query.seller_id
        ? req.query.seller_id
        : req.user.id;
    let q =
      "SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.seller_id = ?";
    let cq = "SELECT COUNT(*) as total FROM products WHERE seller_id = ?";
    const p = [sellerId];
    if (search) {
      q += " AND p.name LIKE ?";
      cq += " AND name LIKE ?";
      p.push(`%${search}%`);
    }
    q += " ORDER BY p.created_at DESC LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    rows.forEach((r) => {
      r.images = parseImages(r.images);
    });
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

app.get(
  "/api/seller/products/:id",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const [products] = await db.query("SELECT * FROM products WHERE id = ?", [
      req.params.id,
    ]);
    if (!products.length)
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan." });
    if (req.user.role !== "admin" && products[0].seller_id !== req.user.id) {
      return res
        .status(403)
        .json({ success: false, message: "Bukan produk Anda." });
    }
    const product = products[0];
    product.images = parseImages(product.images);
    const [variants] = await db.query(
      "SELECT * FROM product_variants WHERE product_id = ?",
      [product.id],
    );
    await attachPricingTiers(variants);
    product.variants = variants;
    res.json({ success: true, data: product });
  },
);

app.post(
  "/api/seller/products",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  (req, res) => saveProduct(req, res, false),
);
app.put(
  "/api/seller/products/:id",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  (req, res) => saveProduct(req, res, true),
);

app.delete(
  "/api/seller/products/:id",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const [p] = await db.query("SELECT seller_id FROM products WHERE id = ?", [
      req.params.id,
    ]);
    if (!p.length)
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan." });
    if (req.user.role !== "admin" && p[0].seller_id !== req.user.id)
      return res
        .status(403)
        .json({ success: false, message: "Bukan produk Anda." });
    await db.query("DELETE FROM products WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: "Produk dihapus." });
  },
);

// ============ SHIPPING (RAJAONGKIR PRO) ============

app.get("/api/shipping/provinces", async (req, res) => {
  try {
    const data = await rajaOngkirService.getProvinces();
    res.json({ success: true, data });
  } catch (e) {
    logger.error("SHIPPING", "GET /api/shipping/provinces failed", {
      error: e.message,
    });
    res.status(e.statusCode || 500).json({
      success: false,
      message: e.message || "Gagal mengambil daftar provinsi.",
    });
  }
});

app.get("/api/shipping/cities", async (req, res) => {
  try {
    const { province_id } = req.query;
    const data = await rajaOngkirService.getCities(province_id);
    res.json({ success: true, data });
  } catch (e) {
    logger.error("SHIPPING", "GET /api/shipping/cities failed", {
      province_id: req.query.province_id,
      error: e.message,
    });
    res.status(e.statusCode || 500).json({
      success: false,
      message: e.message || "Gagal mengambil daftar kota.",
    });
  }
});

app.get("/api/shipping/districts", async (req, res) => {
  try {
    const { city_id } = req.query;
    if (!city_id) {
      return res
        .status(400)
        .json({ success: false, message: "city_id wajib diisi." });
    }
    const data = await rajaOngkirService.getDistricts(city_id);
    res.json({ success: true, data });
  } catch (e) {
    logger.error("SHIPPING", "GET /api/shipping/districts failed", {
      city_id: req.query.city_id,
      error: e.message,
    });
    res.status(e.statusCode || 500).json({
      success: false,
      message: e.message || "Gagal mengambil daftar kecamatan.",
    });
  }
});

app.get("/api/shipping/destination", async (req, res) => {
  try {
    const search = req.query.search || "";
    if (!search) return res.json({ success: true, data: [] });
    const data = await rajaOngkirService.searchDestinations(search);
    res.json({ success: true, data });
  } catch (e) {
    logger.error("SHIPPING", "GET /api/shipping/destination failed", {
      search: req.query.search,
      error: e.message,
    });
    res.status(e.statusCode || 500).json({
      success: false,
      message: e.message || "Gagal mengambil destinasi.",
    });
  }
});

app.get("/api/shipping/sellers-info", async (req, res) => {
  try {
    const ids = String(req.query.ids || "")
      .split(",")
      .map((id) => parseInt(id, 10))
      .filter(Boolean);
    if (!ids.length) return res.json({ success: true, data: {} });
    const defaultOrigin = getDefaultShippingOrigin();
    const [rows] = await db.query(
      `SELECT id, store_name, store_origin_id, store_origin_label FROM users WHERE id IN (?)`,
      [ids],
    );
    const data = {};
    rows.forEach((r) => {
      data[r.id] = {
        store_name: r.store_name,
        has_origin: !!(r.store_origin_id || defaultOrigin),
        store_origin_label: r.store_origin_label,
      };
    });
    res.json({ success: true, data });
  } catch (e) {
    logger.error("SHIPPING", "GET /api/shipping/sellers-info failed", {
      error: e.message,
    });
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil info seller." });
  }
});

app.post("/api/shipping/cost", async (req, res) => {
  try {
    const {
      destination,
      destination_label,
      weight,
      item_value,
      is_cod,
      origin,
      seller_id,
      courier,
      destination_type,
      origin_type,
    } = req.body;
    if (!destination) {
      return res
        .status(400)
        .json({ success: false, message: "Destinasi wajib diisi." });
    }
    let originId = origin || null;
    let sellerRow = null;
    const defaultOrigin = getDefaultShippingOrigin();
    if (seller_id) {
      const [s] = await db.query(
        "SELECT store_origin_id, store_origin_label, store_district_name, store_city_name, store_address FROM users WHERE id = ?",
        [seller_id],
      );
      sellerRow = s[0] || null;
      originId = sellerRow?.store_origin_id || defaultOrigin || null;
      if (!originId) {
        return res.json({ success: true, shipping_available: false, data: [] });
      }
    }
    if (!originId) originId = defaultOrigin;
    if (!originId) {
      return res.status(400).json({
        success: false,
        message: "Origin pengiriman belum dikonfigurasi di environment.",
      });
    }

    const weightGram = Math.max(1, Math.ceil(parseFloat(weight) || 100));

    // Prioritaskan tarif resmi Komerce Delivery (termasuk ID Express Reguler, IDTruck, SiCepat GOKIL, JNE JTR, SAP DRGREG)
    if (komerceDeliveryService.isConfigured() && destination_label) {
      try {
        const cfg = komerceDeliveryService.getConfig();
        const [shipperDestId, receiverDestId] = await Promise.all([
          komerceDeliveryService.resolveDestinationId({
            label:
              sellerRow?.store_origin_label ||
              sellerRow?.store_district_name ||
              sellerRow?.store_city_name,
            address: sellerRow?.store_address,
            fallbackId: cfg.defaultOriginId,
          }),
          komerceDeliveryService.resolveDestinationId({
            label: destination_label,
            fallbackId: null,
          }),
        ]);

        if (shipperDestId && receiverDestId) {
          const weightKg = Number(Math.max(0.1, weightGram / 1000).toFixed(2));
          const komTariffs = await komerceDeliveryService.calculateTariff({
            shipperDestinationId: shipperDestId,
            receiverDestinationId: receiverDestId,
            weightKg,
            itemValue: Math.max(10000, Math.round(Number(item_value) || 50000)),
            isCod: Boolean(is_cod),
          });

          if (Array.isArray(komTariffs) && komTariffs.length > 0) {
            const mapCourierCode = (name) => {
              const u = String(name || "").trim().toUpperCase();
              if (u.includes("IDEXPRESS") || u === "IDE") return "ide";
              if (u.includes("SICEPAT")) return "sicepat";
              if (u.includes("JNE")) return "jne";
              if (u.includes("SAP")) return "sap";
              if (u.includes("JNT")) return "jnt";
              if (u.includes("NINJA")) return "ninja";
              return u.toLowerCase();
            };

            const mapped = komTariffs
              .map((t) => {
                const code = mapCourierCode(t.shipping_name);
                const svc = t.service_name || "REG";
                const isCargo = /TRUCK|JTR|GOKIL|CARGO|DRG/i.test(svc);
                return {
                  code,
                  name: t.shipping_name || code.toUpperCase(),
                  service: svc,
                  description: isCargo
                    ? `${t.shipping_name} Kargo / Truck (${svc})`
                    : `${t.shipping_name} ${svc}`,
                  cost: Math.round(
                    Number(t.shipping_cost_net ?? t.shipping_cost) || 0,
                  ),
                  etd: t.etd || "-",
                  is_cod: Boolean(t.is_cod),
                };
              })
              .filter((x) => x.cost > 0)
              .sort((a, b) => a.cost - b.cost);

            if (mapped.length > 0) {
              return res.json({
                success: true,
                shipping_available: true,
                source: "komerce_delivery",
                couriers: [...new Set(mapped.map((m) => m.code))],
                data: mapped,
              });
            }
          }
        }
      } catch (komErr) {
        logger.warn("SHIPPING", "Komerce tariff fallback to RajaOngkir cost", {
          destination_label,
          error: komErr.message,
        });
      }
    }

    const data = await rajaOngkirService.calculateCost({
      origin: String(originId),
      destination: String(destination),
      weight: weightGram,
      couriers: courier || rajaOngkirService.SUPPORTED_COURIERS,
      originType: origin_type,
      destinationType: destination_type || "district",
    });

    res.json({
      success: true,
      shipping_available: true,
      source: "rajaongkir_cost",
      couriers: rajaOngkirService.SUPPORTED_COURIERS,
      data,
    });
  } catch (e) {
    logger.error("SHIPPING", "POST /api/shipping/cost failed", {
      destination: req.body?.destination,
      seller_id: req.body?.seller_id,
      error: e.message,
    });
    res.status(e.statusCode || 500).json({
      success: false,
      message: e.message || "Gagal hitung ongkir.",
    });
  }
});

// ============ ORDERS ============

app.post(
  "/api/orders",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const rawIdempotencyKey =
      req.body?.idempotency_key || req.headers["x-idempotency-key"] || "";
    const idempotencyKey = String(rawIdempotencyKey).trim().slice(0, 100) || null;
    const inflightKey = `${req.user.id}:${idempotencyKey || "checkout"}`;

    if (inflightOrders.has(inflightKey)) {
      return res.status(409).json({
        success: false,
        message: "Pesanan Anda sedang diproses. Mohon tunggu sebentar dan jangan klik ulang.",
      });
    }
    inflightOrders.set(inflightKey, Date.now());

    const conn = await db.getConnection();
    try {
      const {
        items,
        shipping_address,
        recipient_name,
        recipient_phone,
        notes,
        payment_type,
        shipping_cost,
        shipping_courier,
        shipping_service,
        shipping_etd,
        shipping_cod,
        destination_id,
        destination_label,
        province_id,
        province_name,
        city_id,
        city_name,
        district_id,
        district_name,
        shipping_options,
      } = req.body;

      if (
        !Array.isArray(items) ||
        !items.length ||
        !shipping_address ||
        !recipient_name ||
        !recipient_phone
      ) {
        return res
          .status(400)
          .json({ success: false, message: "Data pesanan tidak lengkap." });
      }

      // 1. Cek Idempotency Key (mencegah order 2x saat double-click / retry jaringan)
      if (idempotencyKey) {
        const [existingByKey] = await conn.query(
          `SELECT id, order_number, seller_id, shipping_cost, shipping_courier, shipping_service, total_amount
           FROM orders
           WHERE buyer_id = ? AND idempotency_key = ?
           ORDER BY id ASC`,
          [req.user.id, idempotencyKey],
        );
        if (existingByKey.length) {
          const existingTotal = existingByKey.reduce(
            (s, o) => s + parseFloat(o.total_amount || 0),
            0,
          );
          logger.info("ORDER", "Duplicate order blocked by idempotency_key", {
            buyer_id: req.user.id,
            idempotencyKey,
            order_ids: existingByKey.map((o) => o.id),
          });
          return res.status(200).json({
            success: true,
            duplicate: true,
            message: "Pesanan sudah dibuat sebelumnya.",
            data: {
              orders: existingByKey.map((o) => ({
                id: o.id,
                order_number: o.order_number,
                seller_id: o.seller_id,
                shipping_cost: parseFloat(o.shipping_cost || 0),
                shipping_courier: o.shipping_courier,
                shipping_service: o.shipping_service,
                total: parseFloat(o.total_amount || 0),
              })),
              total: existingTotal,
            },
          });
        }
      }

      await conn.beginTransaction();

      const validPayTypes = [
        "balance",
        "cod",
        "transfer",
        "doku",
        "doku_va",
        "doku_qris",
      ];
      const payType = validPayTypes.includes(payment_type)
        ? payment_type
        : "balance";
      const deductStockNow = payType === "balance" || payType === "cod";
      const defaultOrigin = getDefaultShippingOrigin();

      // Gabungkan item dengan variant_id yang sama & validasi qty positif
      const mergedItemsMap = new Map();
      for (const rawItem of items) {
        const productId = parseInt(rawItem.product_id, 10);
        const variantId = parseInt(rawItem.variant_id, 10);
        const qty = Number(rawItem.quantity);
        if (
          !productId ||
          !variantId ||
          !Number.isInteger(qty) ||
          qty <= 0 ||
          qty > 9999
        ) {
          throw new Error("Jumlah item pesanan tidak valid.");
        }
        const existing = mergedItemsMap.get(variantId);
        if (existing) {
          existing.quantity += qty;
        } else {
          mergedItemsMap.set(variantId, {
            product_id: productId,
            variant_id: variantId,
            quantity: qty,
          });
        }
      }

      // Urutkan berdasarkan variant_id sebelum FOR UPDATE untuk mencegah deadlock
      const sortedItems = Array.from(mergedItemsMap.values()).sort(
        (a, b) => a.variant_id - b.variant_id,
      );

      const groups = {};
      for (const item of sortedItems) {
        const [variants] = await conn.query(
          `SELECT pv.*, p.name as product_name, p.seller_id, p.weight as product_weight
           FROM product_variants pv
           JOIN products p ON pv.product_id = p.id
           WHERE pv.id = ? AND p.id = ?
           FOR UPDATE`,
          [item.variant_id, item.product_id],
        );
        if (!variants.length) throw new Error("Variant tidak ditemukan.");
        const v = variants[0];
        if (v.stock < item.quantity) {
          throw new Error(
            `Stok ${v.product_name} (${v.model || ""} ${v.variant_name || ""}) tidak cukup (tersisa ${v.stock}).`,
          );
        }

        if (!groups[v.seller_id])
          groups[v.seller_id] = { items: [], productTotal: 0, weight: 0 };
        const price = parseFloat(v.price) || 0;
        groups[v.seller_id].items.push({
          ...item,
          variant: v,
          price,
          cost_price: v.cost_price,
        });
        groups[v.seller_id].productTotal += price * item.quantity;
        groups[v.seller_id].weight +=
          (parseFloat(v.weight) || parseFloat(v.product_weight) || 100) *
          item.quantity;
      }

      // 2. Guard tambahan (tanpa idempotency key): cegah order kembar dalam 15 detik terakhir
      if (!idempotencyKey) {
        const expectedProductTotal = Object.values(groups).reduce(
          (s, g) => s + g.productTotal,
          0,
        );
        const [recentDup] = await conn.query(
          `SELECT id, order_number, seller_id, shipping_cost, shipping_courier, shipping_service, total_amount
           FROM orders
           WHERE buyer_id = ?
             AND payment_type = ?
             AND shipping_address = ?
             AND status != 'cancelled'
             AND created_at >= DATE_SUB(NOW(), INTERVAL 15 SECOND)
           ORDER BY id ASC`,
          [req.user.id, payType, shipping_address],
        );
        const recentProductSum = recentDup.reduce(
          (s, o) => s + (parseFloat(o.total_amount || 0) - parseFloat(o.shipping_cost || 0)),
          0,
        );
        if (
          recentDup.length === Object.keys(groups).length &&
          Math.abs(recentProductSum - expectedProductTotal) < 1
        ) {
          await conn.rollback();
          logger.warn("ORDER", "Duplicate order blocked within 15s window", {
            buyer_id: req.user.id,
            order_ids: recentDup.map((o) => o.id),
          });
          return res.status(200).json({
            success: true,
            duplicate: true,
            message: "Pesanan yang sama baru saja dibuat.",
            data: {
              orders: recentDup.map((o) => ({
                id: o.id,
                order_number: o.order_number,
                seller_id: o.seller_id,
                shipping_cost: parseFloat(o.shipping_cost || 0),
                shipping_courier: o.shipping_courier,
                shipping_service: o.shipping_service,
                total: parseFloat(o.total_amount || 0),
              })),
              total: recentDup.reduce(
                (s, o) => s + parseFloat(o.total_amount || 0),
                0,
              ),
            },
          });
        }
      }

      const orderIds = [];
      let totalAll = 0;

      for (const [sellerId, group] of Object.entries(groups)) {
        const [sellerRows] = await conn.query(
          "SELECT store_origin_id FROM users WHERE id = ?",
          [sellerId],
        );
        const sellerHasOrigin = !!(
          sellerRows[0]?.store_origin_id || defaultOrigin
        );
        const shipOpt = shipping_options?.[sellerId] || {};
        const shipCost = sellerHasOrigin
          ? Math.max(0, parseFloat(shipOpt.cost ?? shipping_cost) || 0)
          : 0;
        const isCod = payType === "cod" || !!shipping_cod || !sellerHasOrigin;

        if (!sellerHasOrigin && payType !== "cod") {
          throw new Error(
            `Toko belum mengatur lokasi pickup. Gunakan COD untuk produk dari toko ini.`,
          );
        }
        if (
          sellerHasOrigin &&
          payType !== "cod" &&
          !shipping_cod &&
          shipOpt.cost === undefined &&
          shipping_cost === undefined
        ) {
          throw new Error("Ongkir belum dipilih untuk semua toko.");
        }
        const orderTotal = group.productTotal + shipCost;
        totalAll += orderTotal;

        const orderNumber = generateOrderNumber();
        const initialPaymentStatus = payType === "balance" ? "paid" : "unpaid";
        const initialOrderStatus = payType === "balance" ? "processing" : "pending";
        const [or] = await conn.query(
          `INSERT INTO orders (order_number, idempotency_key, buyer_id, seller_id, total_amount, product_total, status, payment_type,
          payment_status, stock_deducted, paid_at, shipping_address, recipient_name, recipient_phone, notes, order_date,
          shipping_cost, shipping_courier, shipping_service, shipping_etd, shipping_cod, destination_id, destination_label)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${payType === "balance" ? "NOW()" : "NULL"}, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderNumber,
            idempotencyKey,
            req.user.id,
            sellerId,
            orderTotal,
            group.productTotal,
            initialOrderStatus,
            payType,
            initialPaymentStatus,
            deductStockNow ? 1 : 0,
            shipping_address,
            recipient_name,
            recipient_phone,
            notes || null,
            shipCost,
            shipOpt.courier || shipping_courier || null,
            shipOpt.service || shipping_service || null,
            shipOpt.etd || shipping_etd || null,
            isCod ? 1 : 0,
            destination_id || null,
            destination_label || null,
          ],
        );

        for (const item of group.items) {
          await conn.query(
            `INSERT INTO order_items (order_id, product_id, variant_id, sku, product_name, model, variant_name, quantity, price, cost_price)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              or.insertId,
              item.product_id,
              item.variant_id,
              item.variant.sku,
              item.variant.product_name,
              item.variant.model,
              item.variant.variant_name,
              item.quantity,
              item.price,
              item.variant.cost_price,
            ],
          );

          // PENTING: Stok HANYA dipotong langsung jika pembayaran langsung lunas (Saldo) atau COD.
          // Untuk DOKU / Transfer, stok BELUM terpotong sampai pembayaran benar-benar masuk (PAID)!
          if (deductStockNow) {
            await conn.query(
              "UPDATE product_variants SET stock = stock - ? WHERE id = ?",
              [item.quantity, item.variant_id],
            );
            await conn.query(
              'INSERT INTO stock_logs (variant_id, type, quantity, reference, log_date) VALUES (?, "out", ?, ?, NOW())',
              [item.variant_id, item.quantity, `Order ${orderNumber}`],
            );
            await conn.query(
              "UPDATE products SET sold_count = sold_count + ? WHERE id = ?",
              [item.quantity, item.product_id],
            );
          }
        }

        if (payType === "balance") {
          await recordBalance(
            conn,
            req.user.id,
            "purchase",
            -orderTotal,
            orderNumber,
            `Pembelian ${orderNumber}`,
          );
          await conn.query("UPDATE orders SET balance_used = ? WHERE id = ?", [
            orderTotal,
            or.insertId,
          ]);
        }

        orderIds.push({
          id: or.insertId,
          order_number: orderNumber,
          seller_id: sellerId,
          shipping_cost: shipCost,
          shipping_courier: shipOpt.courier || shipping_courier || null,
          shipping_service: shipOpt.service || shipping_service || null,
          total: orderTotal,
        });
      }

      await conn.commit();
      logger.info("ORDER", "Orders created", {
        buyer_id: req.user.id,
        payment_type: payType,
        stock_deducted_now: deductStockNow,
        idempotencyKey,
        order_ids: orderIds.map((o) => o.id),
        total: totalAll,
      });

      if (payType === "balance" && orderIds.length) {
        Promise.allSettled(
          orderIds.map((o) => autoGenerateShipmentForOrder(o.id, "balance_paid")),
        ).catch(() => {});
      }

      // Auto-simpan alamat pembeli (maks 3 alamat, tidak duplikat)
      autoSaveBuyerAddress(req.user.id, {
        recipient_name,
        recipient_phone,
        address_detail: shipping_address,
        province_id,
        province_name,
        city_id,
        city_name,
        district_id,
        district_name,
        destination_id,
        destination_label,
      }).catch(() => {});

      res.status(201).json({
        success: true,
        message: "Pesanan berhasil dibuat.",
        data: { orders: orderIds, total: totalAll },
      });
    } catch (e) {
      await conn.rollback();
      logger.error("ORDER", "POST /api/orders failed", {
        buyer_id: req.user?.id,
        error: e.message,
      });
      res.status(400).json({
        success: false,
        message: e.message || "Gagal membuat pesanan.",
      });
    } finally {
      conn.release();
      inflightOrders.delete(inflightKey);
    }
  },
);

// ============ DOKU PAYMENT (VA + QRIS) ============

app.post(
  "/api/payments/doku/create",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const { order_id, order_ids, channel } = req.body;
    const targetIds = Array.from(
      new Set(
        (Array.isArray(order_ids)
          ? order_ids
          : order_id
            ? [order_id]
            : []
        )
          .map((id) => parseInt(id, 10))
          .filter(Boolean),
      ),
    ).sort((a, b) => a - b);

    if (!targetIds.length) {
      return res.status(400).json({
        success: false,
        message: "order_id atau order_ids wajib diisi.",
      });
    }

    const dokuLockKey = `${req.user.id}:${targetIds.join(",")}:${channel || "auto"}`;
    if (inflightDokuCreates.has(dokuLockKey)) {
      return res.status(409).json({
        success: false,
        message: "Permintaan pembayaran DOKU sedang diproses. Mohon tunggu.",
      });
    }
    inflightDokuCreates.set(dokuLockKey, Date.now());

    try {
      const [orders] = await db.query(
        "SELECT * FROM orders WHERE id IN (?) AND buyer_id = ? ORDER BY id ASC",
        [targetIds, req.user.id],
      );
      if (orders.length !== targetIds.length) {
        return res.status(404).json({
          success: false,
          message: "Order tidak ditemukan atau bukan milik Anda.",
        });
      }

      for (const order of orders) {
        if (order.payment_status === "paid") {
          return res.status(400).json({
            success: false,
            message: `Order ${order.order_number} sudah dibayar.`,
          });
        }
        if (order.status === "cancelled") {
          return res.status(400).json({
            success: false,
            message: `Order ${order.order_number} sudah dibatalkan.`,
          });
        }
      }

      const selectedChannel =
        channel ||
        (orders[0].payment_type === "doku_va"
          ? "va"
          : orders[0].payment_type === "doku_qris"
            ? "qris"
            : "all");

      // Idempotency Payment Gateway: jika sudah ada invoice DOKU pending & belum expired untuk order ini, pakai ulang!
      const targetIdsJson = JSON.stringify(targetIds);
      const [existingPending] = await db.query(
        `SELECT * FROM doku_payments
         WHERE buyer_id = ?
           AND order_ids = ?
           AND channel = ?
           AND status = 'pending'
           AND payment_url IS NOT NULL
           AND (expired_at IS NULL OR expired_at > DATE_ADD(NOW(), INTERVAL 2 MINUTE))
         ORDER BY id DESC
         LIMIT 1`,
        [req.user.id, targetIdsJson, selectedChannel],
      );

      if (existingPending.length) {
        const reused = existingPending[0];
        logger.info("DOKU", "Reusing existing pending DOKU payment (idempotent)", {
          invoice_number: reused.invoice_number,
          order_ids: targetIds,
          channel: selectedChannel,
        });
        return res.status(200).json({
          success: true,
          reused: true,
          message: "Menggunakan link pembayaran DOKU yang masih aktif.",
          data: {
            invoice_number: reused.invoice_number,
            amount: parseFloat(reused.amount),
            channel: reused.channel,
            token_id: reused.token_id,
            payment_url: reused.payment_url,
            expired_date: reused.expired_at,
            order_ids: targetIds,
          },
        });
      }

      const [items] = await db.query(
        `SELECT oi.*, pv.stock AS current_stock
         FROM order_items oi
         LEFT JOIN product_variants pv ON oi.variant_id = pv.id
         WHERE oi.order_id IN (?)`,
        [targetIds],
      );

      // Pastikan stok masih tersedia sebelum membuat tagihan baru di DOKU (karena stok belum dipotong sebelum bayar)
      for (const order of orders) {
        if (!order.stock_deducted) {
          const orderItems = items.filter((it) => it.order_id === order.id);
          for (const it of orderItems) {
            const avail = parseInt(it.current_stock, 10) || 0;
            if (avail < (parseInt(it.quantity, 10) || 1)) {
              return res.status(400).json({
                success: false,
                message: `Stok ${it.product_name} tidak lagi mencukupi (tersisa ${avail}).`,
              });
            }
          }
        }
      }

      const [buyers] = await db.query(
        "SELECT id, name, email, phone FROM users WHERE id = ?",
        [req.user.id],
      );
      const buyer = buyers[0] || {};

      const totalAmount = Math.round(
        orders.reduce((sum, o) => sum + parseFloat(o.total_amount || 0), 0),
      );
      if (totalAmount <= 0) {
        return res.status(400).json({
          success: false,
          message: "Nominal pembayaran tidak valid.",
        });
      }

      const lineItems = items.map((it) => ({
        name: `${it.product_name}${it.variant_name ? ` (${it.variant_name})` : ""}`,
        price: Math.round(parseFloat(it.price) || 0),
        quantity: parseInt(it.quantity, 10) || 1,
      }));
      const totalShipping = Math.round(
        orders.reduce((sum, o) => sum + parseFloat(o.shipping_cost || 0), 0),
      );
      if (totalShipping > 0) {
        lineItems.push({
          name: "Ongkos Kirim",
          price: totalShipping,
          quantity: 1,
        });
      }
      const lineItemsSum = lineItems.reduce(
        (sum, li) => sum + li.price * li.quantity,
        0,
      );

      const invoiceNumber = `INV-${orders[0].id}-${Date.now()}`;
      const dokuRes = await dokuService.createPayment({
        invoiceNumber,
        amount: totalAmount,
        channel: selectedChannel,
        customer: {
          id: buyer.id,
          name: orders[0].recipient_name || buyer.name,
          email: buyer.email,
          phone: orders[0].recipient_phone || buyer.phone,
          address: orders[0].shipping_address,
        },
        lineItems: lineItemsSum === totalAmount ? lineItems : [],
      });

      const expiredAt = dokuRes.expired_date
        ? new Date(dokuRes.expired_date)
        : null;

      await db.query(
        `INSERT INTO doku_payments
         (invoice_number, buyer_id, order_ids, amount, channel, token_id, payment_url, status, expired_at, doku_response)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [
          dokuRes.invoice_number,
          req.user.id,
          targetIdsJson,
          totalAmount,
          selectedChannel,
          dokuRes.token_id,
          dokuRes.payment_url,
          expiredAt && !Number.isNaN(expiredAt.getTime()) ? expiredAt : null,
          JSON.stringify(dokuRes.raw),
        ],
      );

      await db.query(
        `UPDATE orders
         SET payment_reference = ?, payment_url = ?, payment_channel = ?
         WHERE id IN (?)`,
        [dokuRes.invoice_number, dokuRes.payment_url, selectedChannel, targetIds],
      );

      res.status(201).json({
        success: true,
        message: "Pembayaran DOKU berhasil dibuat.",
        data: {
          invoice_number: dokuRes.invoice_number,
          amount: totalAmount,
          channel: selectedChannel,
          token_id: dokuRes.token_id,
          payment_url: dokuRes.payment_url,
          expired_date: dokuRes.expired_date,
          order_ids: targetIds,
        },
      });
    } catch (e) {
      logger.error("DOKU", "POST /api/payments/doku/create failed", {
        user_id: req.user?.id,
        error: e.message,
      });
      res.status(e.statusCode || 500).json({
        success: false,
        message: e.message || "Gagal membuat pembayaran DOKU.",
      });
    } finally {
      inflightDokuCreates.delete(dokuLockKey);
    }
  },
);

const handleDokuNotification = async (req, res) => {
  try {
    logger.info("DOKU", "Incoming webhook notification", {
      path: req.originalUrl,
      requestId: req.headers["request-id"] || null,
      invoice: req.body?.order?.invoice_number || null,
      status: req.body?.transaction?.status || null,
    });

    const verification = dokuService.verifyNotificationSignature(
      req.headers,
      req.rawBody || JSON.stringify(req.body || {}),
      req.originalUrl,
    );
    if (!verification.valid) {
      return res.status(401).json({
        success: false,
        message: verification.reason || "Signature tidak valid.",
      });
    }

    const invoiceNumber = req.body?.order?.invoice_number;
    const rawStatus = req.body?.transaction?.status;
    const channelName =
      req.body?.channel?.id ||
      req.body?.transaction?.payment_channel_name ||
      req.body?.service?.id ||
      null;

    if (!invoiceNumber || !rawStatus) {
      logger.warn("DOKU", "Notification missing invoice_number or status", {
        body: req.body,
      });
      return res.status(400).json({
        success: false,
        message: "Payload notifikasi DOKU tidak lengkap.",
      });
    }

    const syncResult = await syncDokuPaymentStatus({
      invoiceNumber,
      rawStatus,
      channelName,
      payload: req.body,
      source: "notification",
    });

    if (!syncResult.found) {
      return res.status(404).json({
        success: false,
        message: "Invoice tidak ditemukan.",
      });
    }

    res.json({
      success: true,
      message: "Notifikasi DOKU berhasil diproses.",
      data: syncResult,
    });
  } catch (e) {
    logger.error("DOKU", "Notification handler error", {
      path: req.originalUrl,
      error: e.message,
    });
    res.status(500).json({
      success: false,
      message: "Gagal memproses notifikasi DOKU.",
    });
  }
};

app.post("/api/payments/doku/notification", handleDokuNotification);
app.post("/api/payments/doku/callback", handleDokuNotification);

app.get(
  "/api/payments/doku/status/:invoiceNumber",
  authenticateToken,
  async (req, res) => {
    try {
      const param = String(req.params.invoiceNumber || "").trim();
      let [payments] = await db.query(
        "SELECT * FROM doku_payments WHERE invoice_number = ?",
        [param],
      );
      if (!payments.length) {
        const [orders] = await db.query(
          "SELECT payment_reference FROM orders WHERE order_number = ? AND payment_reference IS NOT NULL LIMIT 1",
          [param],
        );
        if (orders.length) {
          [payments] = await db.query(
            "SELECT * FROM doku_payments WHERE invoice_number = ?",
            [orders[0].payment_reference],
          );
        }
      }

      if (!payments.length) {
        return res.status(404).json({
          success: false,
          message: "Data pembayaran DOKU tidak ditemukan.",
        });
      }

      const payment = payments[0];
      if (req.user.role !== "admin" && payment.buyer_id !== req.user.id) {
        return res.status(403).json({
          success: false,
          message: "Akses ditolak.",
        });
      }

      const statusRes = await dokuService.checkPaymentStatus(
        payment.invoice_number,
      );

      const syncResult = await syncDokuPaymentStatus({
        invoiceNumber: payment.invoice_number,
        rawStatus: statusRes.raw_status,
        channelName: statusRes.channel,
        payload: statusRes.raw,
        source: "check_status",
      });

      const [updatedRows] = await db.query(
        "SELECT invoice_number, amount, channel, payment_channel_name, status, payment_url, expired_at, paid_at, order_ids FROM doku_payments WHERE id = ?",
        [payment.id],
      );
      const updated = updatedRows[0] || payment;

      res.json({
        success: true,
        data: {
          invoice_number: updated.invoice_number,
          amount: parseFloat(updated.amount),
          channel: updated.payment_channel_name || updated.channel,
          status: updated.status,
          raw_status: statusRes.raw_status,
          payment_url: updated.payment_url,
          expired_at: updated.expired_at,
          paid_at: updated.paid_at,
          order_ids: syncResult.order_ids || [],
        },
      });
    } catch (e) {
      logger.error("DOKU", "GET /api/payments/doku/status failed", {
        invoiceNumber: req.params.invoiceNumber,
        error: e.message,
      });
      res.status(e.statusCode || 500).json({
        success: false,
        message: e.message || "Gagal mengecek status pembayaran DOKU.",
      });
    }
  },
);

const getOrdersHandler = async (req, res, roleFilter) => {
  const { page, limit, offset, search } = paginate(req);
  const { status } = req.query;
  let q = `SELECT o.*, buyer.name as buyer_name, seller.store_name as seller_name
    FROM orders o JOIN users buyer ON o.buyer_id = buyer.id JOIN users seller ON o.seller_id = seller.id WHERE 1=1`;
  let cq = `SELECT COUNT(*) as total FROM orders o
    JOIN users buyer ON o.buyer_id = buyer.id JOIN users seller ON o.seller_id = seller.id WHERE 1=1`;
  const p = [];
  if (roleFilter === "pembeli") {
    q += " AND o.buyer_id = ?";
    cq += " AND o.buyer_id = ?";
    p.push(req.user.id);
  }
  if (roleFilter === "seller") {
    q += " AND o.seller_id = ?";
    cq += " AND o.seller_id = ?";
    p.push(req.user.id);
  }
  if (status === "cancel_requested") {
    q +=
      " AND o.cancel_requested = 1 AND o.cancel_request_status = 'pending' AND o.status NOT IN ('cancelled', 'completed', 'returned')";
    cq +=
      " AND o.cancel_requested = 1 AND o.cancel_request_status = 'pending' AND o.status NOT IN ('cancelled', 'completed', 'returned')";
  } else if (status === "appeal_pending") {
    q += " AND o.appeal_status = 'pending'";
    cq += " AND o.appeal_status = 'pending'";
  } else if (status === "return_requested") {
    q +=
      " AND o.return_requested = 1 AND o.status NOT IN ('cancelled', 'returned')";
    cq +=
      " AND o.return_requested = 1 AND o.status NOT IN ('cancelled', 'returned')";
  } else if (status) {
    q += " AND o.status = ?";
    cq += " AND o.status = ?";
    p.push(status);
  }
  if (search) {
    q +=
      " AND (o.order_number LIKE ? OR buyer.name LIKE ? OR seller.store_name LIKE ?)";
    cq +=
      " AND (o.order_number LIKE ? OR buyer.name LIKE ? OR seller.store_name LIKE ?)";
    p.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  q += " ORDER BY o.created_at DESC LIMIT ? OFFSET ?";
  const [rows] = await db.query(q, [...p, limit, offset]);
  if (rows.length) {
    const orderIds = rows.map((r) => r.id);
    const [allItems] = await db.query(
      `SELECT oi.id, oi.order_id, oi.product_id, oi.product_name, oi.model, oi.variant_name, oi.quantity, oi.price, p.images as product_images
       FROM order_items oi
       LEFT JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id IN (?)
       ORDER BY oi.id ASC`,
      [orderIds],
    );
    const itemsByOrder = {};
    for (const it of allItems) {
      const imgs = parseImages(it.product_images);
      if (!itemsByOrder[it.order_id]) itemsByOrder[it.order_id] = [];
      itemsByOrder[it.order_id].push({
        id: it.id,
        product_id: it.product_id,
        product_name: it.product_name,
        model: it.model,
        variant_name: it.variant_name,
        quantity: it.quantity,
        price: it.price,
        product_image: imgs[0] || null,
      });
    }
    for (const row of rows) {
      row.items = itemsByOrder[row.id] || [];
      row.total_qty = row.items.reduce(
        (sum, it) => sum + (parseInt(it.quantity, 10) || 0),
        0,
      );
    }
  }
  const [[{ total }]] = await db.query(cq, p);
  res.json(paginationResponse(rows, page, limit, total));
};

app.get(
  "/api/orders",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  (req, res) => getOrdersHandler(req, res, "pembeli"),
);
app.get(
  "/api/seller/orders",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  (req, res) => getOrdersHandler(req, res, "seller"),
);
app.get(
  "/api/admin/orders",
  authenticateToken,
  authorizeRoles("admin"),
  (req, res) => getOrdersHandler(req, res, "admin"),
);

app.get("/api/orders/:id", authenticateToken, async (req, res) => {
  const [orders] = await db.query(
    `SELECT o.*, buyer.name as buyer_name, seller.store_name as seller_name
     FROM orders o JOIN users buyer ON o.buyer_id = buyer.id JOIN users seller ON o.seller_id = seller.id WHERE o.id = ?`,
    [req.params.id],
  );
  if (!orders.length)
    return res
      .status(404)
      .json({ success: false, message: "Order tidak ditemukan." });
  const order = orders[0];
  if (
    isMember(req.user.role) &&
    order.buyer_id !== req.user.id &&
    order.seller_id !== req.user.id
  )
    return res.status(403).json({ success: false, message: "Akses ditolak." });
  const [items] = await db.query(
    `SELECT oi.*, p.images as product_images
     FROM order_items oi
     LEFT JOIN products p ON oi.product_id = p.id
     WHERE oi.order_id = ?`,
    [order.id],
  );
  order.items = items.map((it) => {
    const imgs = parseImages(it.product_images);
    const { product_images, ...rest } = it;
    return { ...rest, product_image: imgs[0] || null };
  });
  res.json({ success: true, data: order });
});

app.patch(
  "/api/orders/:id/status",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const { status, tracking_number, shipping_courier } = req.body;
      const valid = [
        "pending",
        "processing",
        "shipped",
        "delivered",
        "completed",
        "cancelled",
      ];
      if (!valid.includes(status))
        return res
          .status(400)
          .json({ success: false, message: "Status tidak valid." });

      const [orders] = await conn.query(
        "SELECT * FROM orders WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!orders.length)
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      const order = orders[0];
      if (req.user.role !== "admin" && order.seller_id !== req.user.id)
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });

      if (["cancelled", "completed", "returned"].includes(order.status)) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Pesanan yang sudah selesai, diretur, atau dibatalkan tidak dapat diubah lagi.",
        });
      }

      if (status === "shipped") {
        const finalResi = String(
          tracking_number || order.tracking_number || "",
        ).trim();
        if (!finalResi) {
          await conn.rollback();
          return res.status(400).json({
            success: false,
            message: "Nomor resi wajib diisi saat mengirim pesanan.",
          });
        }
      }

      if (
        status === "cancelled" &&
        !["delivered", "completed", "cancelled"].includes(order.status)
      ) {
        // Hanya kembalikan stok jika stok benar-benar sudah terpotong (mencegah inflasi stok!)
        if (order.stock_deducted) {
          await restockOrderStock(
            conn,
            order,
            `Cancel ${order.order_number}`,
          );
        }
        if (
          order.payment_type === "balance" &&
          parseFloat(order.balance_used) > 0
        ) {
          const [refundClaim] = await conn.query(
            "UPDATE orders SET balance_used = 0 WHERE id = ? AND balance_used > 0",
            [order.id],
          );
          if (refundClaim.affectedRows) {
            await recordBalance(
              conn,
              order.buyer_id,
              "refund",
              parseFloat(order.balance_used),
              order.order_number,
              `Refund ${order.order_number}`,
            );
          }
        }
      }

      if (status === "shipped") {
        const finalResi = String(
          tracking_number || order.tracking_number || "",
        ).trim();
        const finalCourier = shipping_courier
          ? String(shipping_courier).trim().toLowerCase()
          : order.shipping_courier;
        await conn.query(
          "UPDATE orders SET status = ?, tracking_number = ?, shipping_courier = ?, shipped_at = COALESCE(shipped_at, NOW()) WHERE id = ?",
          [status, finalResi, finalCourier, order.id],
        );
      } else {
        await conn.query("UPDATE orders SET status = ? WHERE id = ?", [
          status,
          order.id,
        ]);
      }

      if (["delivered", "completed"].includes(status)) {
        if (order.payment_type === "cod" && order.payment_status !== "paid") {
          await conn.query(
            "UPDATE orders SET payment_status = 'paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = ?",
            [order.id],
          );
          order.payment_status = "paid";
        }
        await releaseSellerPayout(conn, { ...order, status });
      }

      await conn.commit();

      let komerceCancelStatus = null;
      if (
        status === "cancelled" &&
        order.komerce_order_no &&
        komerceDeliveryService.isConfigured()
      ) {
        try {
          await komerceDeliveryService.cancelOrder(order.komerce_order_no);
          komerceCancelStatus = "cancelled";
        } catch (cancelErr) {
          komerceCancelStatus = `failed: ${cancelErr.message}`;
          logger.warn("KOMERCE_DELIVERY", "Failed cancelling Komerce order on local cancel", {
            order_id: order.id,
            order_number: order.order_number,
            komerce_order_no: order.komerce_order_no,
            error: cancelErr.message,
          });
        }
      }

      res.json({
        success: true,
        message: "Status order diperbarui.",
        ...(komerceCancelStatus ? { komerce_cancel: komerceCancelStatus } : {}),
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

// ============ USER SAVED ADDRESSES (MAX 3 + AUTO-SAVE) ============

const autoSaveBuyerAddress = async (userId, data) => {
  try {
    const recipientName = String(data?.recipient_name || "").trim();
    const recipientPhone = String(data?.recipient_phone || "").trim();
    const addressDetail = String(data?.address_detail || "").trim();
    const destinationId = data?.destination_id
      ? String(data.destination_id).trim()
      : null;
    if (!userId || !recipientName || !recipientPhone || !addressDetail) return;

    const [existing] = await db.query(
      "SELECT id, destination_id, address_detail, is_default FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, id ASC",
      [userId],
    );

    const normDetail = addressDetail.toLowerCase().replace(/\s+/g, " ");
    const duplicate = existing.find(
      (a) =>
        String(a.destination_id || "") === String(destinationId || "") &&
        String(a.address_detail || "")
          .toLowerCase()
          .replace(/\s+/g, " ") === normDetail,
    );
    if (duplicate) return;
    if (existing.length >= 3) return;

    const isDefault = existing.length === 0 ? 1 : 0;
    const defaultLabel =
      existing.length === 0 ? "Rumah" : `Alamat ${existing.length + 1}`;

    await db.query(
      `INSERT INTO user_addresses (
        user_id, label, recipient_name, recipient_phone,
        province_id, province_name, city_id, city_name,
        district_id, district_name, destination_id, destination_label,
        address_detail, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        defaultLabel,
        recipientName.slice(0, 120),
        recipientPhone.slice(0, 30),
        data.province_id ? String(data.province_id) : null,
        data.province_name ? String(data.province_name).slice(0, 120) : null,
        data.city_id ? String(data.city_id) : null,
        data.city_name ? String(data.city_name).slice(0, 120) : null,
        data.district_id ? String(data.district_id) : null,
        data.district_name ? String(data.district_name).slice(0, 120) : null,
        destinationId,
        data.destination_label
          ? String(data.destination_label).slice(0, 255)
          : null,
        addressDetail,
        isDefault,
      ],
    );
  } catch (err) {
    logger.warn("ADDRESS", "autoSaveBuyerAddress failed", {
      userId,
      error: err.message,
    });
  }
};

app.get("/api/addresses", authenticateToken, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC, id DESC",
      [req.user.id],
    );
    res.json({ success: true, data: rows });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

app.post("/api/addresses", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const {
      label,
      recipient_name,
      recipient_phone,
      province_id,
      province_name,
      city_id,
      city_name,
      district_id,
      district_name,
      destination_id,
      destination_label,
      address_detail,
      is_default,
    } = req.body;

    if (
      !String(recipient_name || "").trim() ||
      !String(recipient_phone || "").trim() ||
      !String(address_detail || "").trim() ||
      !String(destination_id || city_id || "").trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Nama penerima, nomor HP, wilayah, dan alamat lengkap wajib diisi.",
      });
    }

    await conn.beginTransaction();
    const [existing] = await conn.query(
      "SELECT id FROM user_addresses WHERE user_id = ? FOR UPDATE",
      [req.user.id],
    );
    if (existing.length >= 3) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message:
          "Maksimal 3 alamat tersimpan. Hapus salah satu alamat terlebih dahulu.",
      });
    }

    const makeDefault = existing.length === 0 || Boolean(is_default);
    if (makeDefault) {
      await conn.query(
        "UPDATE user_addresses SET is_default = 0 WHERE user_id = ?",
        [req.user.id],
      );
    }

    const [ins] = await conn.query(
      `INSERT INTO user_addresses (
        user_id, label, recipient_name, recipient_phone,
        province_id, province_name, city_id, city_name,
        district_id, district_name, destination_id, destination_label,
        address_detail, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        String(label || "Rumah").trim().slice(0, 60) || "Rumah",
        String(recipient_name).trim().slice(0, 120),
        String(recipient_phone).trim().slice(0, 30),
        province_id ? String(province_id) : null,
        province_name ? String(province_name).slice(0, 120) : null,
        city_id ? String(city_id) : null,
        city_name ? String(city_name).slice(0, 120) : null,
        district_id ? String(district_id) : null,
        district_name ? String(district_name).slice(0, 120) : null,
        String(destination_id || district_id || city_id),
        destination_label ? String(destination_label).slice(0, 255) : null,
        String(address_detail).trim(),
        makeDefault ? 1 : 0,
      ],
    );

    await conn.commit();
    const [[saved]] = await db.query(
      "SELECT * FROM user_addresses WHERE id = ?",
      [ins.insertId],
    );
    res
      .status(201)
      .json({ success: true, message: "Alamat berhasil disimpan.", data: saved });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

app.put("/api/addresses/:id", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const addrId = parseInt(req.params.id, 10);
    const {
      label,
      recipient_name,
      recipient_phone,
      province_id,
      province_name,
      city_id,
      city_name,
      district_id,
      district_name,
      destination_id,
      destination_label,
      address_detail,
      is_default,
    } = req.body;

    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      "SELECT * FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE",
      [addrId, req.user.id],
    );
    if (!existing) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Alamat tidak ditemukan." });
    }

    if (is_default) {
      await conn.query(
        "UPDATE user_addresses SET is_default = 0 WHERE user_id = ?",
        [req.user.id],
      );
    }

    await conn.query(
      `UPDATE user_addresses SET
        label = ?, recipient_name = ?, recipient_phone = ?,
        province_id = ?, province_name = ?, city_id = ?, city_name = ?,
        district_id = ?, district_name = ?, destination_id = ?, destination_label = ?,
        address_detail = ?, is_default = ?
       WHERE id = ? AND user_id = ?`,
      [
        String(label || existing.label || "Rumah").trim().slice(0, 60),
        String(recipient_name || existing.recipient_name).trim().slice(0, 120),
        String(recipient_phone || existing.recipient_phone).trim().slice(0, 30),
        province_id !== undefined ? province_id : existing.province_id,
        province_name !== undefined ? province_name : existing.province_name,
        city_id !== undefined ? city_id : existing.city_id,
        city_name !== undefined ? city_name : existing.city_name,
        district_id !== undefined ? district_id : existing.district_id,
        district_name !== undefined ? district_name : existing.district_name,
        destination_id !== undefined ? destination_id : existing.destination_id,
        destination_label !== undefined
          ? destination_label
          : existing.destination_label,
        String(address_detail || existing.address_detail).trim(),
        is_default !== undefined ? (is_default ? 1 : 0) : existing.is_default,
        addrId,
        req.user.id,
      ],
    );

    await conn.commit();
    const [[updated]] = await db.query(
      "SELECT * FROM user_addresses WHERE id = ?",
      [addrId],
    );
    res.json({
      success: true,
      message: "Alamat berhasil diperbarui.",
      data: updated,
    });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

app.patch("/api/addresses/:id/default", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const addrId = parseInt(req.params.id, 10);
    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      "SELECT id FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE",
      [addrId, req.user.id],
    );
    if (!existing) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Alamat tidak ditemukan." });
    }
    await conn.query(
      "UPDATE user_addresses SET is_default = 0 WHERE user_id = ?",
      [req.user.id],
    );
    await conn.query(
      "UPDATE user_addresses SET is_default = 1 WHERE id = ? AND user_id = ?",
      [addrId, req.user.id],
    );
    await conn.commit();
    res.json({ success: true, message: "Alamat utama diperbarui." });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

app.delete("/api/addresses/:id", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const addrId = parseInt(req.params.id, 10);
    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      "SELECT id, is_default FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE",
      [addrId, req.user.id],
    );
    if (!existing) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Alamat tidak ditemukan." });
    }
    await conn.query(
      "DELETE FROM user_addresses WHERE id = ? AND user_id = ?",
      [addrId, req.user.id],
    );
    if (existing.is_default) {
      const [rest] = await conn.query(
        "SELECT id FROM user_addresses WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1",
        [req.user.id],
      );
      if (rest.length) {
        await conn.query(
          "UPDATE user_addresses SET is_default = 1 WHERE id = ?",
          [rest[0].id],
        );
      }
    }
    await conn.commit();
    res.json({ success: true, message: "Alamat dihapus." });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

// ============ BUYER CANCEL ORDER & ADMIN CANCEL APPROVAL ============

app.post(
  "/api/orders/:id/cancel",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      const reason = String(req.body?.reason || "Dibatalkan oleh pembeli")
        .trim()
        .slice(0, 500);

      await conn.beginTransaction();
      const [orders] = await conn.query(
        "SELECT * FROM orders WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!orders.length) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: "Pesanan tidak ditemukan." });
      }
      const order = orders[0];
      if (order.buyer_id !== req.user.id) {
        await conn.rollback();
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }
      if (
        ["shipped", "delivered", "completed", "cancelled", "returned"].includes(
          order.status,
        )
      ) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message:
            "Pesanan yang sudah dikirim, selesai, atau dibatalkan tidak dapat dibatalkan.",
        });
      }
      if (
        order.cancel_requested &&
        order.cancel_request_status === "pending"
      ) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message:
            "Pengajuan pembatalan sudah dikirim dan sedang menunggu persetujuan admin.",
        });
      }

      const isDokuPaid =
        String(order.payment_type || "").startsWith("doku") &&
        order.payment_status === "paid";
      const needsAdminApproval = isDokuPaid || order.status === "processing";

      if (needsAdminApproval) {
        await conn.query(
          `UPDATE orders
           SET cancel_requested = 1,
               cancel_request_status = 'pending',
               cancel_reason = ?,
               cancel_requested_at = NOW(),
               cancel_admin_note = NULL
           WHERE id = ?`,
          [reason, order.id],
        );
        await conn.commit();
        return res.json({
          success: true,
          mode: "requested",
          message:
            "Pengajuan pembatalan berhasil dikirim. Admin akan meninjau & menyetujui pengembalian dana serta stok secara otomatis.",
        });
      }

      // Direct cancel: status masih pending & belum dibayar via DOKU
      if (order.stock_deducted) {
        await restockOrderStock(
          conn,
          order,
          `Cancel Pembeli ${order.order_number}`,
        );
      }
      if (
        order.payment_type === "balance" &&
        parseFloat(order.balance_used) > 0
      ) {
        const [refundClaim] = await conn.query(
          "UPDATE orders SET balance_used = 0 WHERE id = ? AND balance_used > 0",
          [order.id],
        );
        if (refundClaim.affectedRows) {
          await recordBalance(
            conn,
            order.buyer_id,
            "refund",
            parseFloat(order.balance_used),
            order.order_number,
            `Refund pembatalan ${order.order_number}`,
          );
        }
      }

      await conn.query(
        `UPDATE orders
         SET status = 'cancelled',
             cancelled_at = NOW(),
             cancel_reason = ?,
             cancel_requested = 0,
             cancel_request_status = 'none'
         WHERE id = ?`,
        [reason, order.id],
      );
      await conn.commit();

      if (order.komerce_order_no && komerceDeliveryService.isConfigured()) {
        komerceDeliveryService
          .cancelOrder(order.komerce_order_no)
          .catch((err) => {
            logger.warn("KOMERCE_DELIVERY", "Auto cancel Komerce failed", {
              order_id: order.id,
              error: err.message,
            });
          });
      }

      res.json({
        success: true,
        mode: "cancelled",
        message: "Pesanan berhasil dibatalkan dan stok telah dikembalikan.",
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

app.post(
  "/api/admin/orders/:id/approve-cancel",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      const adminNote = String(req.body?.admin_note || "Disetujui oleh admin")
        .trim()
        .slice(0, 500);
      const refundToBalance = req.body?.refund_to_balance !== false;

      await conn.beginTransaction();
      const [orders] = await conn.query(
        "SELECT * FROM orders WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!orders.length) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: "Pesanan tidak ditemukan." });
      }
      const order = orders[0];
      if (["cancelled", "completed", "returned"].includes(order.status)) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Pesanan ini sudah tidak dapat dibatalkan.",
        });
      }

      // Kembalikan stok otomatis (aman dari double-restock karena cek stock_deducted)
      if (order.stock_deducted) {
        await restockOrderStock(
          conn,
          order,
          `Approve Cancel ${order.order_number}`,
        );
      }

      let refundedAmount = 0;
      if (
        order.payment_type === "balance" &&
        parseFloat(order.balance_used) > 0
      ) {
        const [refundClaim] = await conn.query(
          "UPDATE orders SET balance_used = 0 WHERE id = ? AND balance_used > 0",
          [order.id],
        );
        if (refundClaim.affectedRows) {
          refundedAmount = parseFloat(order.balance_used);
          await recordBalance(
            conn,
            order.buyer_id,
            "refund",
            refundedAmount,
            order.order_number,
            `Refund pembatalan ${order.order_number}`,
          );
        }
      } else if (
        refundToBalance &&
        order.payment_status === "paid" &&
        order.payment_type !== "cod"
      ) {
        refundedAmount = parseFloat(order.total_amount) || 0;
        if (refundedAmount > 0) {
          await recordBalance(
            conn,
            order.buyer_id,
            "refund",
            refundedAmount,
            order.order_number,
            `Refund DOKU pembatalan ${order.order_number}`,
          );
        }
      }

      await conn.query(
        `UPDATE orders
         SET status = 'cancelled',
             cancelled_at = NOW(),
             cancel_requested = 0,
             cancel_request_status = 'approved',
             cancel_admin_note = ?,
             cancel_resolved_at = NOW()
         WHERE id = ?`,
        [adminNote, order.id],
      );
      await conn.commit();

      if (order.komerce_order_no && komerceDeliveryService.isConfigured()) {
        komerceDeliveryService
          .cancelOrder(order.komerce_order_no)
          .catch((err) => {
            logger.warn("KOMERCE_DELIVERY", "Admin approve-cancel Komerce failed", {
              order_id: order.id,
              error: err.message,
            });
          });
      }

      res.json({
        success: true,
        message:
          refundedAmount > 0
            ? `Pembatalan disetujui. Stok kembali otomatis & dana Rp ${Math.round(refundedAmount).toLocaleString("id-ID")} dikembalikan ke saldo pembeli.`
            : "Pembatalan disetujui & stok telah dikembalikan otomatis.",
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

app.post(
  "/api/admin/orders/:id/reject-cancel",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      const adminNote = String(
        req.body?.admin_note || "Pengajuan pembatalan ditolak oleh admin",
      )
        .trim()
        .slice(0, 500);

      await conn.beginTransaction();
      const [orders] = await conn.query(
        "SELECT id, status FROM orders WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!orders.length) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: "Pesanan tidak ditemukan." });
      }
      await conn.query(
        `UPDATE orders
         SET cancel_requested = 0,
             cancel_request_status = 'rejected',
             cancel_admin_note = ?,
             cancel_resolved_at = NOW()
         WHERE id = ?`,
        [adminNote, req.params.id],
      );
      await conn.commit();
      res.json({
        success: true,
        message: "Pengajuan pembatalan ditolak. Pesanan tetap dilanjutkan.",
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

app.patch(
  "/api/orders/:id/tracking",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    try {
      const { tracking_number, shipping_courier } = req.body;
      const cleanResi = String(tracking_number || "").trim();
      if (!cleanResi || cleanResi.length < 4) {
        return res.status(400).json({
          success: false,
          message: "Nomor resi tidak valid (minimal 4 karakter).",
        });
      }

      const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
        req.params.id,
      ]);
      if (!orders.length) {
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];
      if (req.user.role !== "admin" && order.seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }
      if (["cancelled", "completed"].includes(order.status)) {
        return res.status(400).json({
          success: false,
          message: "Tidak dapat mengubah resi pada pesanan yang sudah selesai atau dibatalkan.",
        });
      }

      const nextStatus =
        order.status === "pending" || order.status === "processing"
          ? "shipped"
          : order.status;
      const finalCourier = shipping_courier
        ? String(shipping_courier).trim().toLowerCase()
        : order.shipping_courier;

      await db.query(
        "UPDATE orders SET tracking_number = ?, shipping_courier = ?, status = ?, shipped_at = COALESCE(shipped_at, NOW()) WHERE id = ?",
        [cleanResi, finalCourier, nextStatus, order.id],
      );

      logger.info("SHIPPING", "Tracking number updated", {
        order_id: order.id,
        order_number: order.order_number,
        courier: finalCourier,
        tracking_number: cleanResi,
      });

      res.json({
        success: true,
        message: "Nomor resi berhasil disimpan.",
        data: {
          tracking_number: cleanResi,
          shipping_courier: finalCourier,
          status: nextStatus,
        },
      });
    } catch (e) {
      logger.error("SHIPPING", "PATCH /api/orders/:id/tracking failed", {
        order_id: req.params.id,
        error: e.message,
      });
      res
        .status(500)
        .json({ success: false, message: "Gagal menyimpan nomor resi." });
    }
  },
);

app.get("/api/orders/:id/tracking", authenticateToken, async (req, res) => {
  try {
    const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
      req.params.id,
    ]);
    if (!orders.length) {
      return res
        .status(404)
        .json({ success: false, message: "Order tidak ditemukan." });
    }
    const order = orders[0];
    if (
      req.user.role !== "admin" &&
      order.buyer_id !== req.user.id &&
      order.seller_id !== req.user.id
    ) {
      return res.status(403).json({ success: false, message: "Akses ditolak." });
    }
    if (!order.tracking_number) {
      return res.status(400).json({
        success: false,
        message: "Nomor resi belum diinput oleh penjual.",
      });
    }
    if (!order.shipping_courier || order.shipping_courier.toUpperCase() === "COD") {
      return res.status(400).json({
        success: false,
        message: "Kurir pengiriman tidak mendukung pelacakan resi otomatis.",
      });
    }

    let tracking = null;
    let komerceDetail = null;

    // 1. Cek Komerce Delivery (order detail jika ada komerce_order_no + history AWB untuk JNE/SiCepat/IDExpress/SAP)
    if (komerceDeliveryService.isConfigured()) {
      if (order.komerce_order_no) {
        try {
          komerceDetail = await komerceDeliveryService.getOrderDetail(
            order.komerce_order_no,
          );
        } catch (err) {
          logger.warn("KOMERCE_DELIVERY", "Failed reading order detail during tracking", {
            order_id: order.id,
            komerce_order_no: order.komerce_order_no,
            error: err.message,
          });
        }
      }

      const rawCourierForKomerce = String(
        komerceDetail?.shipping || order.shipping_courier || "",
      ).toLowerCase();
      const komerceTrackable = /jne|sicepat|ide|idexpress|truck|sap|ninja|jnt/i.test(
        rawCourierForKomerce,
      );
      if (komerceTrackable) {
        try {
          const komHistory = await komerceDeliveryService.trackHistoryAwb({
            shipping: komerceDetail?.shipping || order.shipping_courier,
            airwayBill: order.tracking_number,
          });
          if (komHistory && (komHistory.manifest?.length || komHistory.delivered)) {
            tracking = komHistory;
          }
        } catch {
          // Lanjut ke RajaOngkir / fallback status Komerce
        }
      }
    }

    // 2. Coba lacak via RajaOngkir Waybill API (untuk kurir yg didukung: jne, jnt, spx, sap, ninja, dll)
    const RAJAONGKIR_WAYBILL_COURIERS = new Set([
      "jne",
      "jnt",
      "ninja",
      "tiki",
      "pos",
      "anteraja",
      "sap",
      "lion",
      "wahana",
      "first",
      "spx",
    ]);
    if (!tracking) {
      const waybillCourier = String(
        komerceDetail?.shipping || order.shipping_courier || "",
      )
        .trim()
        .toLowerCase();
      try {
        if (!RAJAONGKIR_WAYBILL_COURIERS.has(waybillCourier)) {
          throw new Error(`Kurir ${waybillCourier.toUpperCase()} menggunakan tracking Komerce/Web Resmi.`);
        }
        tracking = await rajaOngkirService.trackWaybill({
          awb: order.tracking_number,
          courier: waybillCourier,
          lastPhoneNumber: order.recipient_phone || "",
        });
      } catch (waybillErr) {
        // 3. Jika resi baru terbuat (belum discan kurir / mode Sandbox) tapi order Komerce valid, tampilkan status Komerce
        if (komerceDetail) {
          const cfg = komerceDeliveryService.getConfig();
          const kStatus = komerceDetail.order_status || "Dipacking";
          const isDelivered = /terkirim|selesai|delivered/i.test(kStatus);
          const courierName = String(
            komerceDetail.shipping || order.shipping_courier || "",
          ).toUpperCase();

          tracking = {
            delivered: isDelivered,
            status: kStatus,
            summary: {
              courier_name: courierName,
              waybill_number: order.tracking_number,
              origin: komerceDetail.shipper_name || "",
              destination: komerceDetail.receiver_name || "",
              status: kStatus,
            },
            delivery_status: {
              status: kStatus,
            },
            manifest: [
              {
                date: komerceDetail.order_date || "",
                time: "",
                description: cfg.isSandbox
                  ? `Status Komerce: ${kStatus}. Resi dibuat di mode Sandbox (riwayat scan kurir real-time aktif saat menggunakan key Production & paket sudah discan kurir).`
                  : `Status Komerce: ${kStatus}. Menunggu paket diserahkan/dijemput dan discan oleh kurir ${courierName}.`,
                location: komerceDetail.shipper_name || "",
              },
              {
                date: komerceDetail.order_date || "",
                time: "",
                description: `Resi otomatis berhasil dibuat (${order.tracking_number}) • Ref ${order.komerce_order_no}`,
                location: courierName,
              },
            ],
          };
        } else {
          const fallbackTrackUrl = await resolveCourierTrackingUrl(
            order.shipping_courier,
            order.tracking_number,
            order.shipping_service,
          );
          if (fallbackTrackUrl) {
            const cName = String(order.shipping_courier || "").toUpperCase();
            tracking = {
              delivered: false,
              status: "DIKIRIM",
              summary: {
                courier_name: cName,
                waybill_number: order.tracking_number,
                status: "DIKIRIM",
              },
              delivery_status: { status: "DIKIRIM" },
              manifest: [
                {
                  date: order.shipped_at ? String(order.shipped_at).slice(0, 10) : "",
                  time: "",
                  description: `Gunakan tombol "Buka Web Resmi Kurir" untuk melihat pelacakan langsung di website ${cName} (Resi: ${order.tracking_number}).`,
                  location: cName,
                },
              ],
            };
          } else {
            throw waybillErr;
          }
        }
      }
    }

    const trackingUrl = await resolveCourierTrackingUrl(
      komerceDetail?.shipping || order.shipping_courier,
      order.tracking_number,
      order.shipping_service,
    );

    const detectedStatus =
      tracking.status ||
      tracking.delivery_status?.status ||
      komerceDetail?.order_status ||
      "";

    // Auto-deteksi RETURN / RTS langsung dari status kurir / Komerce
    if (
      isReturnedStatus(detectedStatus) &&
      ["processing", "shipped", "delivered"].includes(order.status) &&
      !order.return_fee_charged
    ) {
      await processOrderReturnInternal(order.id, {
        returnShippingCost: komerceDetail?.return_cost ?? order.shipping_cost,
        reason: `Otomatis terdeteksi Return/RTS dari kurir (${detectedStatus})`,
        refundBuyer: true,
        source: "tracking_auto_rts",
      });
    } else if (
      (tracking.delivered || isDeliveredStatus(detectedStatus)) &&
      order.status === "shipped"
    ) {
      await markOrderDeliveredInternal(order.id, "tracking_auto_delivered");
    }

    res.json({
      success: true,
      data: {
        order_number: order.order_number,
        tracking_number: order.tracking_number,
        courier: order.shipping_courier,
        service: order.shipping_service,
        shipped_at: order.shipped_at,
        delivered: tracking.delivered,
        status: tracking.status,
        tracking_url: trackingUrl,
        summary: tracking.summary,
        delivery_status: tracking.delivery_status,
        manifest: tracking.manifest,
      },
    });
  } catch (e) {
    logger.error("SHIPPING", "GET /api/orders/:id/tracking failed", {
      order_id: req.params.id,
      error: e.message,
    });
    res.status(e.statusCode || 500).json({
      success: false,
      message: e.message || "Gagal melacak resi di RajaOngkir.",
    });
  }
});

app.post(
  "/api/orders/:id/generate-awb",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    try {
      const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
        req.params.id,
      ]);
      if (!orders.length) {
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];
      if (req.user.role !== "admin" && order.seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }
      if (["cancelled", "completed"].includes(order.status)) {
        return res.status(400).json({
          success: false,
          message: "Pesanan sudah selesai atau dibatalkan.",
        });
      }
      if (order.payment_type !== "cod" && order.payment_status !== "paid") {
        return res.status(400).json({
          success: false,
          message: "Pesanan belum lunas. Resi otomatis dibuat setelah pembayaran berhasil.",
        });
      }

      const result = await autoGenerateShipmentForOrder(
        order.id,
        "seller_manual_trigger",
        { force: true },
      );

      if (result.skipped) {
        return res.status(400).json({
          success: false,
          message:
            result.reason === "non_expedition_courier"
              ? "Pesanan ini tidak menggunakan kurir ekspedisi."
              : "Gagal memproses resi otomatis.",
        });
      }

      if (!result.tracking_number) {
        return res.status(400).json({
          success: false,
          message: `Order Komerce (${result.komerce_order_no}) dibuat, namun pickup/AWB gagal dari ekspedisi.`,
          data: result,
        });
      }

      res.json({
        success: true,
        message: result.sandbox_fallback
          ? `Resi otomatis berhasil dibuat (${result.tracking_number}) via Komerce Sandbox.`
          : `Resi otomatis berhasil dibuat (${result.tracking_number})!`,
        data: result,
      });
    } catch (e) {
      logger.error("KOMERCE_DELIVERY", "POST /api/orders/:id/generate-awb failed", {
        order_id: req.params.id,
        error: e.message,
      });
      res.status(e.statusCode || 500).json({
        success: false,
        message: e.message || "Gagal membuat resi otomatis di Komerce.",
      });
    }
  },
);

app.get(
  "/api/orders/:id/label",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    try {
      const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
        req.params.id,
      ]);
      if (!orders.length) {
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];
      if (req.user.role !== "admin" && order.seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }

      let labelUrl = order.shipping_label_url;
      const diskPath = labelUrl
        ? path.join(__dirname, labelUrl.replace(/^\/+/, ""))
        : null;

      if (!labelUrl || (diskPath && !fs.existsSync(diskPath))) {
        if (!order.komerce_order_no) {
          return res.status(400).json({
            success: false,
            message:
              "Label belum tersedia. Klik 'Generate Resi Otomatis' terlebih dahulu.",
          });
        }
        const label = await komerceDeliveryService.printLabel(
          order.komerce_order_no,
          {
            page: req.query.page || "page_5",
            orderNumber: order.order_number,
            uploadDir,
          },
        );
        labelUrl = label.publicUrl;
        if (labelUrl) {
          await db.query(
            "UPDATE orders SET shipping_label_url = ? WHERE id = ?",
            [labelUrl, order.id],
          );
        }
      }

      if (!labelUrl) {
        return res.status(400).json({
          success: false,
          message: "Label PDF tidak tersedia dari Komerce.",
        });
      }

      res.json({
        success: true,
        data: {
          order_number: order.order_number,
          komerce_order_no: order.komerce_order_no,
          tracking_number: order.tracking_number,
          shipping_label_url: labelUrl,
        },
      });
    } catch (e) {
      logger.error("KOMERCE_DELIVERY", "GET /api/orders/:id/label failed", {
        order_id: req.params.id,
        error: e.message,
      });
      res.status(e.statusCode || 500).json({
        success: false,
        message: e.message || "Gagal mengambil label pengiriman.",
      });
    }
  },
);

app.patch(
  "/api/orders/:id/confirm-received",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const [orders] = await conn.query(
        "SELECT * FROM orders WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!orders.length) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];
      if (order.buyer_id !== req.user.id) {
        await conn.rollback();
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }
      if (!["shipped", "delivered"].includes(order.status)) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Pesanan hanya bisa dikonfirmasi setelah dikirim.",
        });
      }

      if (order.payment_type === "cod" && order.payment_status !== "paid") {
        await conn.query(
          "UPDATE orders SET status = 'completed', payment_status = 'paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = ?",
          [order.id],
        );
        order.payment_status = "paid";
      } else {
        await conn.query("UPDATE orders SET status = 'completed' WHERE id = ?", [
          order.id,
        ]);
      }
      await releaseSellerPayout(conn, { ...order, status: "completed" });
      await conn.commit();

      res.json({
        success: true,
        message: "Pesanan selesai! Dana bersih (setelah potongan biaya platform) telah dicairkan ke penjual.",
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({
        success: false,
        message: e.message || "Gagal mengonfirmasi pesanan diterima.",
      });
    } finally {
      conn.release();
    }
  },
);

// Webhook Status Pengiriman Komerce / Ekspedisi (otomatis RTS/Return -> potong saldo seller, Delivered -> cairkan saldo seller)
const handleKomerceShippingWebhook = async (req, res) => {
  try {
    const body = req.body || {};
    const komerceOrderNo = String(
      body.order_no || body.data?.order_no || "",
    ).trim();
    const awb = String(
      body.awb || body.cnote || body.airway_bill || body.data?.awb || "",
    ).trim();
    const rawStatus = String(
      body.order_status ||
        body.status ||
        body.last_status ||
        body.data?.order_status ||
        body.data?.status ||
        "",
    ).trim();
    const returnCostFromWebhook =
      body.return_cost ?? body.rts_cost ?? body.data?.return_cost;

    logger.info("KOMERCE_WEBHOOK", "Incoming shipping webhook", {
      komerceOrderNo,
      awb,
      rawStatus,
    });

    if (!komerceOrderNo && !awb) {
      return res
        .status(400)
        .json({ success: false, message: "order_no atau awb wajib ada." });
    }

    const [orders] = await db.query(
      "SELECT * FROM orders WHERE (komerce_order_no = ? AND ? != '') OR (tracking_number = ? AND ? != '') LIMIT 1",
      [komerceOrderNo, komerceOrderNo, awb, awb],
    );
    if (!orders.length) {
      return res
        .status(404)
        .json({ success: false, message: "Order tidak ditemukan." });
    }

    const order = orders[0];
    let action = "ignored";

    if (isReturnedStatus(rawStatus)) {
      const ret = await processOrderReturnInternal(order.id, {
        returnShippingCost: returnCostFromWebhook ?? order.shipping_cost,
        reason: `Otomatis dari webhook ekspedisi (${rawStatus})`,
        refundBuyer: true,
        source: "komerce_webhook",
      });
      action = ret.ok ? "returned_and_charged_seller" : "already_returned";
    } else if (isDeliveredStatus(rawStatus)) {
      await markOrderDeliveredInternal(order.id, "komerce_webhook");
      action = "delivered_and_released_payout";
    } else if (order.status === "processing" && isInTransitStatus(rawStatus)) {
      await db.query(
        "UPDATE orders SET status = 'shipped', shipped_at = COALESCE(shipped_at, NOW()) WHERE id = ? AND status = 'processing'",
        [order.id],
      );
      action = "shipped";
    }

    res.json({
      success: true,
      message: "Webhook pengiriman berhasil diproses.",
      data: {
        order_id: order.id,
        order_number: order.order_number,
        action,
      },
    });
  } catch (e) {
    logger.error("KOMERCE_WEBHOOK", "Shipping webhook error", {
      error: e.message,
    });
    res.status(500).json({
      success: false,
      message: "Gagal memproses webhook pengiriman.",
    });
  }
};

app.post("/api/shipping/komerce/webhook", handleKomerceShippingWebhook);
app.post("/api/shipping/webhook", handleKomerceShippingWebhook);

// Pembeli mengajukan komplain/retur barang (salah kirim, rusak, tidak sesuai deskripsi, dll)
app.post(
  "/api/orders/:id/request-return",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    try {
      const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
        req.params.id,
      ]);
      if (!orders.length) {
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];
      if (order.buyer_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }
      if (!["shipped", "delivered"].includes(order.status)) {
        return res.status(400).json({
          success: false,
          message: "Retur hanya dapat diajukan saat pesanan dikirim atau baru diterima.",
        });
      }
      const reason = String(req.body?.reason || "").trim().slice(0, 500);
      const unboxingVideo = String(req.body?.unboxing_video || "").trim().slice(0, 500);
      const isCodOrder =
        order.payment_type === "cod" || Boolean(order.shipping_cod);

      if (!reason) {
        return res.status(400).json({
          success: false,
          message: "Pilih atau isi alasan retur terlebih dahulu.",
        });
      }
      if (isCodOrder && !unboxingVideo) {
        return res.status(400).json({
          success: false,
          message:
            "Untuk retur pesanan COD, pembeli wajib mengupload video unboxing saat membuka paket.",
        });
      }

      await db.query(
        `UPDATE orders
         SET return_requested = 1,
             return_status = 'requested',
             return_reason = ?,
             return_unboxing_video = COALESCE(NULLIF(?, ''), return_unboxing_video)
         WHERE id = ?`,
        [reason, unboxingVideo, order.id],
      );

      logger.info("ORDER", "Buyer requested return", {
        order_id: order.id,
        order_number: order.order_number,
        buyer_id: req.user.id,
        is_cod: isCodOrder,
        has_unboxing_video: Boolean(unboxingVideo),
        reason,
      });

      res.json({
        success: true,
        message:
          "Pengajuan retur berhasil dikirim. Penjual dapat meninjau/mengajukan banding & Admin akan memutuskan.",
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: e.message || "Gagal mengajukan retur.",
      });
    }
  },
);

// Penjual mengajukan banding retur (wajib: foto resi, foto barang dikembalikan, video packing)
app.post(
  "/api/orders/:id/appeal",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    try {
      const [orders] = await db.query("SELECT * FROM orders WHERE id = ?", [
        req.params.id,
      ]);
      if (!orders.length) {
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];
      if (order.seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }
      if (!order.return_requested && order.status !== "returned") {
        return res.status(400).json({
          success: false,
          message: "Banding hanya dapat diajukan untuk pesanan yang diretur.",
        });
      }
      if (order.appeal_status === "pending") {
        return res.status(400).json({
          success: false,
          message: "Banding sudah diajukan dan sedang menunggu keputusan Admin.",
        });
      }
      if (order.appeal_status === "approved") {
        return res.status(400).json({
          success: false,
          message: "Banding untuk pesanan ini sudah disetujui (ACC) oleh Admin.",
        });
      }

      const reason = String(req.body?.reason || "").trim().slice(0, 1000);
      const resiPhoto = String(req.body?.resi_photo || "").trim().slice(0, 500);
      const itemPhoto = String(req.body?.item_photo || "").trim().slice(0, 500);
      const packingVideo = String(req.body?.packing_video || "").trim().slice(0, 500);

      if (!resiPhoto) {
        return res.status(400).json({
          success: false,
          message: "Foto resi saat barang diterima wajib diupload.",
        });
      }
      if (!itemPhoto) {
        return res.status(400).json({
          success: false,
          message: "Foto barang yang dikembalikan wajib diupload.",
        });
      }
      if (!packingVideo) {
        return res.status(400).json({
          success: false,
          message: "Video packing saat pengiriman wajib diupload.",
        });
      }
      if (!reason) {
        return res.status(400).json({
          success: false,
          message: "Penjelasan / kronologi banding wajib diisi.",
        });
      }

      await db.query(
        `UPDATE orders
         SET appeal_status = 'pending',
             appeal_reason = ?,
             appeal_resi_photo = ?,
             appeal_item_photo = ?,
             appeal_packing_video = ?,
             appeal_submitted_at = NOW(),
             appeal_admin_note = NULL
         WHERE id = ?`,
        [reason, resiPhoto, itemPhoto, packingVideo, order.id],
      );

      logger.info("ORDER", "Seller submitted return appeal", {
        order_id: order.id,
        order_number: order.order_number,
        seller_id: req.user.id,
      });

      res.json({
        success: true,
        message: "Banding berhasil diajukan! Menunggu keputusan ACC / Tolak dari Admin.",
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: e.message || "Gagal mengajukan banding.",
      });
    }
  },
);

// Admin memutuskan ACC / Tolak Banding Penjual
app.post(
  "/api/admin/orders/:id/resolve-appeal",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      const decision = String(req.body?.decision || "").trim().toLowerCase();
      const adminNote = String(req.body?.admin_note || "").trim().slice(0, 500);

      if (!["approved", "rejected"].includes(decision)) {
        return res.status(400).json({
          success: false,
          message: "Keputusan tidak valid. Pilih 'approved' (ACC) atau 'rejected' (Tolak).",
        });
      }

      await conn.beginTransaction();
      const [orders] = await conn.query(
        "SELECT * FROM orders WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!orders.length) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      const order = orders[0];

      let refundedSellerCost = 0;
      if (decision === "approved") {
        // ACC Banding: menangkan penjual -> batalkan pengajuan retur & kembalikan biaya retur jika sudah sempat terpotong
        if (
          order.return_fee_charged &&
          parseFloat(order.return_shipping_cost || 0) > 0
        ) {
          refundedSellerCost = parseFloat(order.return_shipping_cost);
          await recordBalance(
            conn,
            order.seller_id,
            "refund",
            refundedSellerCost,
            order.order_number,
            `Pengembalian biaya retur (Banding ACC) ${order.order_number}`,
          );
          await conn.query(
            "UPDATE orders SET return_fee_charged = 0 WHERE id = ?",
            [order.id],
          );
        }

        await conn.query(
          `UPDATE orders
           SET appeal_status = 'approved',
               return_status = 'rejected',
               return_requested = 0,
               appeal_admin_note = ?,
               appeal_resolved_at = NOW()
           WHERE id = ?`,
          [adminNote || "Banding penjual disetujui (ACC) oleh admin.", order.id],
        );
      } else {
        // Tolak Banding: retur tetap diproses sesuai bukti pembeli
        await conn.query(
          `UPDATE orders
           SET appeal_status = 'rejected',
               appeal_admin_note = ?,
               appeal_resolved_at = NOW()
           WHERE id = ?`,
          [adminNote || "Banding penjual ditolak oleh admin.", order.id],
        );
      }

      await conn.commit();
      logger.info("ORDER", `Admin resolved seller appeal: ${decision}`, {
        order_id: order.id,
        order_number: order.order_number,
        admin_id: req.user.id,
        refundedSellerCost,
      });

      res.json({
        success: true,
        message:
          decision === "approved"
            ? refundedSellerCost > 0
              ? `Banding penjual di-ACC! Biaya retur Rp ${Math.round(refundedSellerCost).toLocaleString("id-ID")} dikembalikan ke saldo penjual.`
              : "Banding penjual di-ACC! Pengajuan retur pembeli ditolak."
            : "Banding penjual ditolak. Anda dapat melanjutkan proses retur.",
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({
        success: false,
        message: e.message || "Gagal memproses keputusan banding.",
      });
    } finally {
      conn.release();
    }
  },
);

// Return / RTS Order (biaya return dibebankan ke saldo seller)
app.post(
  "/api/orders/:id/return",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    try {
      const [orders] = await db.query("SELECT seller_id FROM orders WHERE id = ?", [
        req.params.id,
      ]);
      if (!orders.length) {
        return res
          .status(404)
          .json({ success: false, message: "Order tidak ditemukan." });
      }
      if (req.user.role !== "admin" && orders[0].seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }

      const result = await processOrderReturnInternal(req.params.id, {
        returnShippingCost: req.body?.return_shipping_cost,
        reason: req.body?.reason,
        refundBuyer: req.body?.refund_buyer !== false,
        source: req.user.role === "admin" ? "admin_return" : "seller_return",
      });

      if (!result.ok) {
        return res
          .status(result.statusCode || 400)
          .json({ success: false, message: result.message });
      }

      const cost = result.data.return_shipping_cost;
      res.json({
        success: true,
        message:
          cost > 0
            ? `Order ditandai Return. Biaya return Rp ${cost.toLocaleString("id-ID")} otomatis dibebankan ke saldo seller.`
            : "Order ditandai Return dan stok dikembalikan.",
        data: result.data,
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: e.message || "Gagal memproses return pesanan.",
      });
    }
  },
);

// Seller dashboard stats
app.get(
  "/api/seller/dashboard",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const sellerId = req.user.id;
    const [[rev]] = await db.query(
      `SELECT COALESCE(SUM(product_total),0) as total_revenue,
              COALESCE(SUM(platform_fee_amount),0) as total_platform_fee,
              COUNT(*) as total_orders
       FROM orders WHERE seller_id = ? AND status NOT IN ('cancelled', 'returned')`,
      [sellerId],
    );
    const [[retStats]] = await db.query(
      `SELECT COUNT(*) as returned_orders, COALESCE(SUM(return_shipping_cost),0) as total_return_fees
       FROM orders WHERE seller_id = ? AND status = 'returned'`,
      [sellerId],
    );
    const [[pending]] = await db.query(
      'SELECT COUNT(*) as c FROM orders WHERE seller_id = ? AND status = "pending"',
      [sellerId],
    );
    const [[products]] = await db.query(
      "SELECT COUNT(*) as c FROM products WHERE seller_id = ?",
      [sellerId],
    );
    const [[userRow]] = await db.query(
      "SELECT balance, bank_name, bank_account_number, bank_account_name, withdraw_pin FROM users WHERE id = ?",
      [sellerId],
    );
    const [recent] = await db.query(
      `SELECT DATE(order_date) as date, SUM(product_total) as revenue, COUNT(*) as orders
       FROM orders WHERE seller_id = ? AND status NOT IN ('cancelled', 'returned') AND order_date >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       GROUP BY DATE(order_date) ORDER BY date`,
      [sellerId],
    );
    const platformFeePercent = await getPlatformFeePercent(db);
    res.json({
      success: true,
      data: {
        total_revenue: parseFloat(rev.total_revenue),
        total_platform_fee: parseFloat(rev.total_platform_fee || 0),
        total_return_fees: parseFloat(retStats?.total_return_fees || 0),
        returned_orders: Number(retStats?.returned_orders || 0),
        platform_fee_percent: platformFeePercent,
        total_orders: rev.total_orders,
        pending_orders: pending.c,
        total_products: products.c,
        balance: parseFloat(userRow?.balance || 0),
        bank_name: userRow?.bank_name || "",
        bank_account_number: userRow?.bank_account_number || "",
        bank_account_name: userRow?.bank_account_name || "",
        has_pin: !!userRow?.withdraw_pin,
        chart: recent,
      },
    });
  },
);

// ============ SELLER PAYOUT (REKENING, PIN & TARIK SALDO) ============

app.get(
  "/api/seller/payout-settings",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    try {
      const [[u]] = await db.query(
        "SELECT balance, bank_name, bank_account_number, bank_account_name, withdraw_pin FROM users WHERE id = ?",
        [req.user.id],
      );
      if (!u) {
        return res
          .status(404)
          .json({ success: false, message: "User tidak ditemukan." });
      }
      res.json({
        success: true,
        data: {
          balance: parseFloat(u.balance || 0),
          bank_name: u.bank_name || "",
          bank_account_number: u.bank_account_number || "",
          bank_account_name: u.bank_account_name || "",
          has_pin: !!u.withdraw_pin,
        },
      });
    } catch (e) {
      logger.error("WITHDRAW", "GET /api/seller/payout-settings failed", {
        user_id: req.user?.id,
        error: e.message,
      });
      res.status(500).json({
        success: false,
        message: "Gagal mengambil pengaturan pencairan saldo.",
      });
    }
  },
);

app.put(
  "/api/seller/bank-account",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    try {
      const { bank_name, bank_account_number, bank_account_name, pin } =
        req.body;
      const cleanBank = String(bank_name || "").trim();
      const cleanNumber = String(bank_account_number || "").replace(/\D/g, "");
      const cleanHolder = String(bank_account_name || "").trim();

      if (!cleanBank || !cleanNumber || !cleanHolder) {
        return res.status(400).json({
          success: false,
          message: "Nama bank, nomor rekening, dan nama pemilik wajib diisi.",
        });
      }
      if (cleanNumber.length < 5 || cleanNumber.length > 30) {
        return res.status(400).json({
          success: false,
          message: "Nomor rekening harus berupa 5-30 digit angka.",
        });
      }

      const [[u]] = await db.query(
        "SELECT bank_account_number, withdraw_pin FROM users WHERE id = ?",
        [req.user.id],
      );
      if (!u) {
        return res
          .status(404)
          .json({ success: false, message: "User tidak ditemukan." });
      }

      if (u.bank_account_number && u.withdraw_pin) {
        if (!pin || !(await bcrypt.compare(String(pin), u.withdraw_pin))) {
          return res.status(400).json({
            success: false,
            message: "Masukkan PIN penarikan yang benar untuk mengubah nomor rekening.",
          });
        }
      }

      await db.query(
        "UPDATE users SET bank_name = ?, bank_account_number = ?, bank_account_name = ? WHERE id = ?",
        [cleanBank, cleanNumber, cleanHolder, req.user.id],
      );

      logger.info("WITHDRAW", "Seller bank account updated", {
        user_id: req.user.id,
        bank_name: cleanBank,
      });

      res.json({
        success: true,
        message: "Nomor rekening berhasil disimpan.",
        data: {
          bank_name: cleanBank,
          bank_account_number: cleanNumber,
          bank_account_name: cleanHolder,
        },
      });
    } catch (e) {
      logger.error("WITHDRAW", "PUT /api/seller/bank-account failed", {
        user_id: req.user?.id,
        error: e.message,
      });
      res.status(500).json({
        success: false,
        message: "Gagal menyimpan nomor rekening.",
      });
    }
  },
);

app.put(
  "/api/seller/withdraw-pin",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    try {
      const { pin, confirm_pin, old_pin, password } = req.body;
      const cleanPin = String(pin || "").trim();
      const cleanConfirm = String(confirm_pin || "").trim();

      if (!/^\d{6}$/.test(cleanPin)) {
        return res.status(400).json({
          success: false,
          message: "PIN penarikan harus tepat 6 digit angka.",
        });
      }
      if (cleanPin !== cleanConfirm) {
        return res.status(400).json({
          success: false,
          message: "Konfirmasi PIN tidak cocok.",
        });
      }

      const [[u]] = await db.query(
        "SELECT withdraw_pin, password FROM users WHERE id = ?",
        [req.user.id],
      );
      if (!u) {
        return res
          .status(404)
          .json({ success: false, message: "User tidak ditemukan." });
      }

      if (u.withdraw_pin) {
        let verified = false;
        if (old_pin && (await bcrypt.compare(String(old_pin), u.withdraw_pin))) {
          verified = true;
        } else if (password && (await bcrypt.compare(String(password), u.password))) {
          verified = true;
        }
        if (!verified) {
          return res.status(400).json({
            success: false,
            message: "PIN lama atau password akun tidak sesuai.",
          });
        }
      }

      const hashedPin = await bcrypt.hash(cleanPin, 10);
      await db.query("UPDATE users SET withdraw_pin = ? WHERE id = ?", [
        hashedPin,
        req.user.id,
      ]);

      logger.info("WITHDRAW", "Seller withdraw PIN updated", {
        user_id: req.user.id,
      });

      res.json({
        success: true,
        message: u.withdraw_pin
          ? "PIN penarikan berhasil diperbarui."
          : "PIN penarikan berhasil dibuat.",
      });
    } catch (e) {
      logger.error("WITHDRAW", "PUT /api/seller/withdraw-pin failed", {
        user_id: req.user?.id,
        error: e.message,
      });
      res.status(500).json({
        success: false,
        message: "Gagal menyimpan PIN penarikan.",
      });
    }
  },
);

app.post(
  "/api/seller/withdraw",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const wdKey = String(req.user.id);
    if (inflightWithdraws.has(wdKey)) {
      return res.status(409).json({
        success: false,
        message: "Permintaan penarikan sedang diproses. Mohon tunggu.",
      });
    }
    inflightWithdraws.set(wdKey, Date.now());

    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const { amount, pin } = req.body;
      const amt = Math.floor(parseFloat(amount) || 0);

      if (!amt || amt < 10000) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Minimum penarikan saldo adalah Rp 10.000.",
        });
      }
      if (!/^\d{6}$/.test(String(pin || "").trim())) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "PIN penarikan harus 6 digit angka.",
        });
      }

      const [dupWd] = await conn.query(
        `SELECT id FROM withdraw_requests
         WHERE user_id = ? AND amount = ? AND status = 'pending'
           AND created_at >= DATE_SUB(NOW(), INTERVAL 10 SECOND)
         LIMIT 1`,
        [req.user.id, amt],
      );
      if (dupWd.length) {
        await conn.rollback();
        return res.status(409).json({
          success: false,
          message: "Permintaan penarikan yang sama baru saja dikirim. Cek riwayat penarikan.",
        });
      }

      const [users] = await conn.query(
        "SELECT id, balance, bank_name, bank_account_number, bank_account_name, withdraw_pin FROM users WHERE id = ? FOR UPDATE",
        [req.user.id],
      );
      if (!users.length) {
        await conn.rollback();
        return res
          .status(404)
          .json({ success: false, message: "User tidak ditemukan." });
      }
      const u = users[0];

      if (!u.bank_name || !u.bank_account_number || !u.bank_account_name) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Lengkapi nomor rekening terlebih dahulu sebelum menarik saldo.",
        });
      }
      if (!u.withdraw_pin) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Buat PIN penarikan 6 digit terlebih dahulu.",
        });
      }

      const pinMatch = await bcrypt.compare(String(pin).trim(), u.withdraw_pin);
      if (!pinMatch) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "PIN penarikan salah.",
        });
      }

      if (parseFloat(u.balance) < amt) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Saldo tidak mencukupi.",
        });
      }

      const [ins] = await conn.query(
        `INSERT INTO withdraw_requests (user_id, amount, bank_name, bank_account_number, bank_account_name, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`,
        [
          req.user.id,
          amt,
          u.bank_name,
          u.bank_account_number,
          u.bank_account_name,
        ],
      );

      const newBalance = await recordBalance(
        conn,
        req.user.id,
        "withdraw",
        -amt,
        `WD-${ins.insertId}`,
        `Penarikan saldo ke ${u.bank_name} ${u.bank_account_number} (${u.bank_account_name})`,
      );

      await conn.commit();
      logger.info("WITHDRAW", "Seller withdraw request created", {
        withdraw_id: ins.insertId,
        user_id: req.user.id,
        amount: amt,
        bank_name: u.bank_name,
      });

      res.status(201).json({
        success: true,
        message: "Permintaan penarikan saldo dikirim. Menunggu proses admin.",
        data: { id: ins.insertId, amount: amt, balance: newBalance },
      });
    } catch (e) {
      await conn.rollback();
      logger.error("WITHDRAW", "POST /api/seller/withdraw failed", {
        user_id: req.user?.id,
        error: e.message,
      });
      res.status(400).json({
        success: false,
        message: e.message || "Gagal mengajukan penarikan saldo.",
      });
    } finally {
      conn.release();
      inflightWithdraws.delete(wdKey);
    }
  },
);

app.get(
  "/api/seller/withdrawals",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    try {
      const { page, limit, offset } = paginate(req);
      const [rows] = await db.query(
        "SELECT * FROM withdraw_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
        [req.user.id, limit, offset],
      );
      const [[{ total }]] = await db.query(
        "SELECT COUNT(*) as total FROM withdraw_requests WHERE user_id = ?",
        [req.user.id],
      );
      res.json(paginationResponse(rows, page, limit, total));
    } catch (e) {
      res.status(500).json({
        success: false,
        message: "Gagal mengambil riwayat penarikan saldo.",
      });
    }
  },
);

app.get(
  "/api/admin/withdrawals",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    try {
      const { page, limit, offset, search } = paginate(req);
      const { status } = req.query;
      let q =
        "SELECT w.*, u.name as user_name, u.username, u.store_name FROM withdraw_requests w JOIN users u ON w.user_id = u.id WHERE 1=1";
      let cq =
        "SELECT COUNT(*) as total FROM withdraw_requests w JOIN users u ON w.user_id = u.id WHERE 1=1";
      const p = [];
      if (status) {
        q += " AND w.status = ?";
        cq += " AND w.status = ?";
        p.push(status);
      }
      if (search) {
        q +=
          " AND (u.name LIKE ? OR u.username LIKE ? OR w.bank_account_number LIKE ?)";
        cq +=
          " AND (u.name LIKE ? OR u.username LIKE ? OR w.bank_account_number LIKE ?)";
        p.push(`%${search}%`, `%${search}%`, `%${search}%`);
      }
      q += " ORDER BY w.created_at DESC LIMIT ? OFFSET ?";
      const [rows] = await db.query(q, [...p, limit, offset]);
      const [[{ total }]] = await db.query(cq, p);
      res.json(paginationResponse(rows, page, limit, total));
    } catch (e) {
      res.status(500).json({
        success: false,
        message: "Gagal mengambil daftar penarikan saldo.",
      });
    }
  },
);

app.patch(
  "/api/admin/withdrawals/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const { status, admin_note } = req.body;
      if (!["approved", "rejected"].includes(status)) {
        await conn.rollback();
        return res
          .status(400)
          .json({ success: false, message: "Status harus approved atau rejected." });
      }

      const [rows] = await conn.query(
        "SELECT * FROM withdraw_requests WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!rows.length) {
        await conn.rollback();
        return res.status(404).json({
          success: false,
          message: "Permintaan penarikan tidak ditemukan.",
        });
      }
      const wd = rows[0];
      if (wd.status !== "pending") {
        await conn.rollback();
        return res
          .status(400)
          .json({ success: false, message: "Permintaan penarikan sudah diproses." });
      }

      if (status === "rejected") {
        await recordBalance(
          conn,
          wd.user_id,
          "refund",
          parseFloat(wd.amount),
          `WD-${wd.id}`,
          `Pengembalian dana penarikan ditolak${admin_note ? `: ${admin_note}` : ""}`,
        );
      }

      await conn.query(
        "UPDATE withdraw_requests SET status = ?, admin_note = ? WHERE id = ?",
        [status, admin_note || null, wd.id],
      );

      await conn.commit();
      logger.info("WITHDRAW", `Admin ${status} withdraw request`, {
        withdraw_id: wd.id,
        user_id: wd.user_id,
        amount: wd.amount,
      });

      res.json({
        success: true,
        message: `Penarikan saldo ${status === "approved" ? "disetujui" : "ditolak dan saldo dikembalikan"}.`,
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

// ============ BALANCE & TOPUP ============

app.get("/api/balance", authenticateToken, async (req, res) => {
  const [users] = await db.query("SELECT balance FROM users WHERE id = ?", [
    req.user.id,
  ]);
  const { page, limit, offset } = paginate(req);
  const [tx] = await db.query(
    "SELECT * FROM balance_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
    [req.user.id, limit, offset],
  );
  const [[{ total }]] = await db.query(
    "SELECT COUNT(*) as total FROM balance_transactions WHERE user_id = ?",
    [req.user.id],
  );
  res.json({
    success: true,
    data: { balance: parseFloat(users[0]?.balance || 0), transactions: tx },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  });
});

app.get("/api/payment-methods", async (req, res) => {
  const [rows] = await db.query(
    "SELECT * FROM payment_methods WHERE is_active = 1",
  );
  res.json({ success: true, data: rows });
});

app.post(
  "/api/topup",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  upload.single("proof"),
  async (req, res) => {
    const { amount } = req.body;
    const amt = parseFloat(amount);
    if (!amt || amt < 10000)
      return res
        .status(400)
        .json({ success: false, message: "Minimum topup Rp 10.000." });
    const proof = req.file
      ? `/uploads-happy-shopping/${req.file.filename}`
      : null;
    await db.query(
      "INSERT INTO topup_requests (user_id, amount, proof_image) VALUES (?, ?, ?)",
      [req.user.id, amt, proof],
    );
    res.status(201).json({
      success: true,
      message: "Permintaan topup dikirim. Menunggu konfirmasi admin.",
    });
  },
);

app.get(
  "/api/topup",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const { page, limit, offset } = paginate(req);
    const [rows] = await db.query(
      "SELECT * FROM topup_requests WHERE user_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?",
      [req.user.id, limit, offset],
    );
    const [[{ total }]] = await db.query(
      "SELECT COUNT(*) as total FROM topup_requests WHERE user_id = ?",
      [req.user.id],
    );
    res.json(paginationResponse(rows, page, limit, total));
  },
);

app.get(
  "/api/admin/topup",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    const { status } = req.query;
    let q = `SELECT t.*, u.name as user_name, u.username FROM topup_requests t JOIN users u ON t.user_id = u.id WHERE 1=1`;
    let cq =
      "SELECT COUNT(*) as total FROM topup_requests t JOIN users u ON t.user_id = u.id WHERE 1=1";
    const p = [];
    if (status) {
      q += " AND t.status = ?";
      cq += " AND t.status = ?";
      p.push(status);
    }
    if (search) {
      q += " AND (u.name LIKE ? OR u.username LIKE ?)";
      cq += " AND (u.name LIKE ? OR u.username LIKE ?)";
      p.push(`%${search}%`, `%${search}%`);
    }
    q += " ORDER BY t.created_at DESC LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

app.patch(
  "/api/admin/topup/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const { status, admin_note } = req.body;
      if (!["approved", "rejected"].includes(status)) {
        await conn.rollback();
        return res
          .status(400)
          .json({ success: false, message: "Status topup harus approved atau rejected." });
      }
      const [rows] = await conn.query(
        "SELECT * FROM topup_requests WHERE id = ? FOR UPDATE",
        [req.params.id],
      );
      if (!rows.length)
        return res
          .status(404)
          .json({ success: false, message: "Topup tidak ditemukan." });
      const topup = rows[0];
      if (topup.status !== "pending")
        return res
          .status(400)
          .json({ success: false, message: "Topup sudah diproses." });

      if (status === "approved") {
        await recordBalance(
          conn,
          topup.user_id,
          "topup",
          parseFloat(topup.amount),
          `TOPUP-${topup.id}`,
          "Topup saldo disetujui admin",
        );
      }
      await conn.query(
        "UPDATE topup_requests SET status = ?, admin_note = ? WHERE id = ?",
        [status, admin_note || null, topup.id],
      );
      await conn.commit();
      res.json({
        success: true,
        message: `Topup ${status === "approved" ? "disetujui" : "ditolak"}.`,
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

app.get(
  "/api/admin/balance/search",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { search } = req.query;
    if (!search)
      return res
        .status(400)
        .json({ success: false, message: "Keyword wajib." });
    const [users] = await db.query(
      `SELECT id, username, name, role, balance, store_name FROM users
     WHERE role IN ('seller','pembeli') AND (username LIKE ? OR name LIKE ? OR store_name LIKE ?) LIMIT 20`,
      [`%${search}%`, `%${search}%`, `%${search}%`],
    );
    users.forEach((u) => {
      u.balance = parseFloat(u.balance);
    });
    res.json({ success: true, data: users });
  },
);

app.post(
  "/api/admin/balance/adjust",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      const { user_id, amount, note } = req.body;
      const amt = parseFloat(amount);
      if (!user_id || !amt)
        return res
          .status(400)
          .json({ success: false, message: "User dan amount wajib." });
      const newBalance = await recordBalance(
        conn,
        user_id,
        "adjustment",
        amt,
        "ADMIN-ADJ",
        note || "Penyesuaian saldo admin",
      );
      await conn.commit();
      res.json({
        success: true,
        message: "Saldo disesuaikan.",
        data: { balance: newBalance },
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({ success: false, message: e.message });
    } finally {
      conn.release();
    }
  },
);

app.get(
  "/api/admin/balance/transactions",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    let q = `SELECT bt.*, u.name as user_name, u.username, u.role FROM balance_transactions bt JOIN users u ON bt.user_id = u.id WHERE 1=1`;
    let cq =
      "SELECT COUNT(*) as total FROM balance_transactions bt JOIN users u ON bt.user_id = u.id WHERE 1=1";
    const p = [];
    if (search) {
      q += " AND (u.name LIKE ? OR u.username LIKE ? OR bt.reference LIKE ?)";
      cq += " AND (u.name LIKE ? OR u.username LIKE ? OR bt.reference LIKE ?)";
      p.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    q += " ORDER BY bt.created_at DESC LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

// ============ ADMIN USERS ============

app.get(
  "/api/admin/users",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    const { role } = req.query;
    let q =
      "SELECT id, username, name, email, phone, role, balance, store_name, is_active, created_at FROM users WHERE 1=1";
    let cq = "SELECT COUNT(*) as total FROM users WHERE 1=1";
    const p = [];
    if (role) {
      q += " AND role = ?";
      cq += " AND role = ?";
      p.push(role);
    }
    if (search) {
      q += " AND (username LIKE ? OR name LIKE ? OR store_name LIKE ?)";
      cq += " AND (username LIKE ? OR name LIKE ? OR store_name LIKE ?)";
      p.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    q += " ORDER BY created_at DESC LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    rows.forEach((r) => {
      r.balance = parseFloat(r.balance);
    });
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

app.patch(
  "/api/admin/users/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { is_active, role, name, email, phone } = req.body;
    await db.query(
      "UPDATE users SET is_active=?, role=?, name=?, email=?, phone=? WHERE id=?",
      [is_active ? 1 : 0, role, name, email, phone, req.params.id],
    );
    res.json({ success: true, message: "User diperbarui." });
  },
);

app.get(
  "/api/admin/dashboard",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const [[users]] = await db.query(
      'SELECT COUNT(*) as total, SUM(role="seller") as sellers, SUM(role="pembeli") as buyers FROM users',
    );
    const [[orders]] = await db.query(
      `SELECT COUNT(*) as total,
              COALESCE(SUM(total_amount),0) as revenue,
              COALESCE(SUM(platform_fee_amount),0) as total_platform_fee
       FROM orders WHERE status NOT IN ("cancelled", "returned")`,
    );
    const [[returns]] = await db.query(
      `SELECT COUNT(*) as total_returned,
              COALESCE(SUM(return_shipping_cost),0) as total_return_fees
       FROM orders WHERE status = "returned"`,
    );
    const [[products]] = await db.query(
      "SELECT COUNT(*) as total FROM products",
    );
    const [[pendingTopup]] = await db.query(
      'SELECT COUNT(*) as c FROM topup_requests WHERE status = "pending"',
    );
    const platformFeePercent = await getPlatformFeePercent(db);
    res.json({
      success: true,
      data: {
        users,
        orders: {
          ...orders,
          total_platform_fee: parseFloat(orders.total_platform_fee || 0),
        },
        returns: {
          total_returned: Number(returns?.total_returned || 0),
          total_return_fees: parseFloat(returns?.total_return_fees || 0),
        },
        platform_fee_percent: platformFeePercent,
        products: products.total,
        pending_topup: pendingTopup.c,
      },
    });
  },
);

// ============ CHAT ============

app.get("/api/chat/conversations", authenticateToken, async (req, res) => {
  const asSeller = req.query.as === "seller";
  const q = asSeller
    ? `SELECT c.*, u.name as partner_name, u.avatar as partner_avatar FROM chat_conversations c JOIN users u ON c.buyer_id = u.id WHERE c.seller_id = ? ORDER BY c.last_message_at DESC`
    : `SELECT c.*, u.store_name as partner_name, u.avatar as partner_avatar FROM chat_conversations c JOIN users u ON c.seller_id = u.id WHERE c.buyer_id = ? ORDER BY c.last_message_at DESC`;
  const [rows] = await db.query(q, [req.user.id]);
  res.json({ success: true, data: rows });
});

app.post(
  "/api/chat/conversations",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  async (req, res) => {
    const { seller_id, product_id } = req.body;
    if (!seller_id)
      return res.status(400).json({ success: false, message: "Seller wajib." });
    const [existing] = await db.query(
      "SELECT * FROM chat_conversations WHERE buyer_id = ? AND seller_id = ?",
      [req.user.id, seller_id],
    );
    if (existing.length) return res.json({ success: true, data: existing[0] });
    const [r] = await db.query(
      "INSERT INTO chat_conversations (buyer_id, seller_id, product_id) VALUES (?, ?, ?)",
      [req.user.id, seller_id, product_id || null],
    );
    const [conv] = await db.query(
      "SELECT * FROM chat_conversations WHERE id = ?",
      [r.insertId],
    );
    res.status(201).json({ success: true, data: conv[0] });
  },
);

app.get(
  "/api/chat/conversations/:id/messages",
  authenticateToken,
  async (req, res) => {
    const [conv] = await db.query(
      "SELECT * FROM chat_conversations WHERE id = ?",
      [req.params.id],
    );
    if (!conv.length)
      return res
        .status(404)
        .json({ success: false, message: "Conversation tidak ditemukan." });
    const c = conv[0];
    if (req.user.id !== c.buyer_id && req.user.id !== c.seller_id)
      return res
        .status(403)
        .json({ success: false, message: "Akses ditolak." });
    const [messages] = await db.query(
      `SELECT m.*, u.name as sender_name FROM chat_messages m JOIN users u ON m.sender_id = u.id
     WHERE m.conversation_id = ? ORDER BY m.created_at ASC`,
      [req.params.id],
    );
    res.json({ success: true, data: messages });
  },
);

app.post(
  "/api/chat/conversations/:id/messages",
  authenticateToken,
  async (req, res) => {
    try {
      const { message } = req.body;
      const [conv] = await db.query(
        "SELECT * FROM chat_conversations WHERE id = ?",
        [req.params.id],
      );
      if (!conv.length)
        return res
          .status(404)
          .json({ success: false, message: "Conversation tidak ditemukan." });
      const c = conv[0];
      if (req.user.id !== c.buyer_id && req.user.id !== c.seller_id)
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });

      const sanitized = sanitizeChatMessage(message);
      if (!sanitized.allowed)
        return res
          .status(400)
          .json({ success: false, message: sanitized.message });

      const [r] = await db.query(
        "INSERT INTO chat_messages (conversation_id, sender_id, message, original_message, is_filtered) VALUES (?, ?, ?, ?, ?)",
        [
          req.params.id,
          req.user.id,
          sanitized.message,
          message,
          sanitized.isFiltered ? 1 : 0,
        ],
      );
      await db.query(
        "UPDATE chat_conversations SET last_message = ?, last_message_at = NOW() WHERE id = ?",
        [sanitized.message, req.params.id],
      );
      res.status(201).json({
        success: true,
        data: {
          id: r.insertId,
          message: sanitized.message,
          is_filtered: sanitized.isFiltered,
        },
      });
    } catch (e) {
      res
        .status(500)
        .json({ success: false, message: "Gagal mengirim pesan." });
    }
  },
);

// ============ SETTINGS & PAYMENT METHODS ADMIN ============

app.get("/api/settings", async (req, res) => {
  const [rows] = await db.query("SELECT `key`, `value` FROM settings");
  const settings = {};
  rows.forEach((r) => {
    settings[r.key] = r.value;
  });
  res.json({ success: true, data: settings });
});

app.put(
  "/api/admin/settings",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    for (const [key, value] of Object.entries(req.body)) {
      await db.query(
        "INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = ?",
        [key, value, value],
      );
    }
    res.json({ success: true, message: "Settings diperbarui." });
  },
);

app.get(
  "/api/admin/payment-methods",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const [rows] = await db.query("SELECT * FROM payment_methods ORDER BY id");
    res.json({ success: true, data: rows });
  },
);

app.post(
  "/api/admin/payment-methods",
  authenticateToken,
  authorizeRoles("admin"),
  upload.single("qr_code_image"),
  async (req, res) => {
    const { name, type, account_number, account_name, is_active } = req.body;
    const qr = req.file ? `/uploads-happy-shopping/${req.file.filename}` : null;
    await db.query(
      "INSERT INTO payment_methods (name, type, account_number, account_name, qr_code_image, is_active) VALUES (?, ?, ?, ?, ?, ?)",
      [name, type, account_number, account_name, qr, is_active === "0" ? 0 : 1],
    );
    res
      .status(201)
      .json({ success: true, message: "Metode pembayaran ditambahkan." });
  },
);

app.put(
  "/api/admin/payment-methods/:id",
  authenticateToken,
  authorizeRoles("admin"),
  upload.single("qr_code_image"),
  async (req, res) => {
    const { name, type, account_number, account_name, is_active } = req.body;
    const qr = req.file
      ? `/uploads-happy-shopping/${req.file.filename}`
      : req.body.qr_code_image;
    await db.query(
      "UPDATE payment_methods SET name=?, type=?, account_number=?, account_name=?, qr_code_image=COALESCE(?, qr_code_image), is_active=? WHERE id=?",
      [
        name,
        type,
        account_number,
        account_name,
        qr,
        is_active === "0" ? 0 : 1,
        req.params.id,
      ],
    );
    res.json({ success: true, message: "Metode pembayaran diperbarui." });
  },
);

app.delete(
  "/api/admin/payment-methods/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    await db.query("DELETE FROM payment_methods WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: "Metode pembayaran dihapus." });
  },
);

app.get("/api/health", (_, res) =>
  res.json({ success: true, message: "Happy Shopping API is running." }),
);

Promise.all([
  ensureOtpTable(),
  ensureEmailVerifiedColumn(),
  ensurePasswordResetsTable(),
  ensureDokuAndShippingSchema(),
  ensureSellerWithdrawSchema(),
])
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
