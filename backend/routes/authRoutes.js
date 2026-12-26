const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../config/db");
const logger = require("../utils/logger");
const { authenticateToken } = require("../middlewares/auth");
const { authRateLimiter } = require("../middlewares/security");
const { buildAuthResponse, hasStoreSetup } = require("../utils/helpers");
const {
  formatWaNumber,
  maskEmail,
  createAndSendOtp,
  createAndSendResetOtp,
  findActiveUserForReset,
} = require("../utils/notifier");

const router = express.Router();

// Terapkan rate limit ketat pada endpoint autentikasi & OTP untuk mencegah brute-force / spam OTP
router.use(
  [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/verify-otp",
    "/api/auth/resend-otp",
    "/api/auth/forgot-password",
    "/api/auth/verify-reset-otp",
    "/api/auth/reset-password",
  ],
  authRateLimiter,
);

router.post("/api/auth/register", async (req, res) => {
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

router.post("/api/auth/login", async (req, res) => {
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

router.post("/api/auth/verify-otp", async (req, res) => {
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

router.post("/api/auth/resend-otp", async (req, res) => {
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


router.post("/api/auth/forgot-password", async (req, res) => {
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

router.post("/api/auth/verify-reset-otp", async (req, res) => {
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

router.post("/api/auth/reset-password", async (req, res) => {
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

router.get("/api/auth/profile", authenticateToken, async (req, res) => {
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

router.put("/api/auth/profile", authenticateToken, async (req, res) => {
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


module.exports = router;
