const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../config/db");
const { upload } = require("../config/upload");
const logger = require("../utils/logger");
const {
  authenticateToken,
  authorizeRoles,
  MEMBER_ROLES,
} = require("../middlewares/auth");
const { sensitiveActionLimiter } = require("../middlewares/security");
const {
  paginate,
  paginationResponse,
  recordBalance,
  getPlatformFeePercent,
} = require("../utils/helpers");
const { inflightWithdraws } = require("../services/orderCoreService");

const router = express.Router();

router.use("/api/seller/withdraw", sensitiveActionLimiter);

router.get(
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

router.get(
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

router.put(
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

router.put(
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

router.post(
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

router.get(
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

router.get(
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

router.patch(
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

router.get("/api/balance", authenticateToken, async (req, res) => {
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


router.post(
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

router.get(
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

router.get(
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

router.patch(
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

router.get(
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

router.post(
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

router.get(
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


router.get(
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


module.exports = router;
