const express = require("express");
const db = require("../config/db");
const logger = require("../utils/logger");
const dokuService = require("../services/dokuService");
const {
  authenticateToken,
  authorizeRoles,
  MEMBER_ROLES,
} = require("../middlewares/auth");
const { sensitiveActionLimiter } = require("../middlewares/security");
const {
  inflightDokuCreates,
  syncDokuPaymentStatus,
} = require("../services/orderCoreService");

const router = express.Router();

router.use("/api/payments/doku/create", sensitiveActionLimiter);

router.post(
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

router.post("/api/payments/doku/notification", handleDokuNotification);
router.post("/api/payments/doku/callback", handleDokuNotification);

router.get(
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


router.get("/api/payment-methods", async (req, res) => {
  const [rows] = await db.query(
    "SELECT * FROM payment_methods WHERE is_active = 1",
  );
  res.json({ success: true, data: rows });
});


module.exports = router;
