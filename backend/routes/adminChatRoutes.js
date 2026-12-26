const express = require("express");
const db = require("../config/db");
const { upload } = require("../config/upload");
const cache = require("../middlewares/cache");
const {
  authenticateToken,
  authorizeRoles,
  MEMBER_ROLES,
} = require("../middlewares/auth");
const {
  paginate,
  paginationResponse,
  sanitizeChatMessage,
} = require("../utils/helpers");

const router = express.Router();

router.get(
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

router.patch(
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


router.get("/api/chat/conversations", authenticateToken, async (req, res) => {
  const asSeller = req.query.as === "seller";
  const q = asSeller
    ? `SELECT c.*, u.name as partner_name, u.avatar as partner_avatar FROM chat_conversations c JOIN users u ON c.buyer_id = u.id WHERE c.seller_id = ? ORDER BY c.last_message_at DESC`
    : `SELECT c.*, u.store_name as partner_name, u.avatar as partner_avatar FROM chat_conversations c JOIN users u ON c.seller_id = u.id WHERE c.buyer_id = ? ORDER BY c.last_message_at DESC`;
  const [rows] = await db.query(q, [req.user.id]);
  res.json({ success: true, data: rows });
});

router.post(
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

router.get(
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

router.post(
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


router.get("/api/settings", async (req, res) => {
  const cached = cache.get("settings:all");
  if (cached) return res.json({ success: true, data: cached });
  const [rows] = await db.query("SELECT `key`, `value` FROM settings");
  const settings = {};
  rows.forEach((r) => {
    settings[r.key] = r.value;
  });
  cache.set("settings:all", settings, 120);
  res.json({ success: true, data: settings });
});

router.put(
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
    cache.del("settings:all");
    res.json({ success: true, message: "Settings diperbarui." });
  },
);

router.get(
  "/api/admin/payment-methods",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const [rows] = await db.query("SELECT * FROM payment_methods ORDER BY id");
    res.json({ success: true, data: rows });
  },
);

router.post(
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

router.put(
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

router.delete(
  "/api/admin/payment-methods/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    await db.query("DELETE FROM payment_methods WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: "Metode pembayaran dihapus." });
  },
);


module.exports = router;
