const https = require("https");
const nodemailer = require("nodemailer");
const db = require("../config/db");
const logger = require("./logger");
const { generateOtp } = require("./helpers");

const FONNTE_TOKEN = process.env.FONNTE_TOKEN || "";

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


module.exports = {
  formatWaNumber,
  sendWhatsApp,
  waTemplates,
  getMailTransporter,
  maskEmail,
  sendEmail,
  buildOtpEmailHtml,
  createAndSendOtp,
  createAndSendResetOtp,
  findActiveUserForReset,
};
