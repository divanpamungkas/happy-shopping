const fs = require("fs");
const path = require("path");
const express = require("express");
const db = require("../config/db");
const { uploadDir } = require("../config/upload");
const logger = require("../utils/logger");
const rajaOngkirService = require("../services/rajaOngkirService");
const komerceDeliveryService = require("../services/komerceDeliveryService");
const {
  authenticateToken,
  authorizeRoles,
  MEMBER_ROLES,
  isMember,
} = require("../middlewares/auth");
const { sensitiveActionLimiter } = require("../middlewares/security");
const {
  getDefaultShippingOrigin,
  paginate,
  paginationResponse,
  parseImages,
  generateOrderNumber,
  recordBalance,
} = require("../utils/helpers");
const {
  resolveCourierTrackingUrl,
  inflightOrders,
  deductOrderStock,
  restockOrderStock,
  releaseSellerPayout,
  isReturnedStatus,
  isDeliveredStatus,
  processOrderReturnInternal,
  markOrderDeliveredInternal,
  autoGenerateShipmentForOrder,
  autoSaveBuyerAddress,
} = require("../services/orderCoreService");

const router = express.Router();

router.use("/api/orders", (req, res, next) => {
  if (req.method === "POST" && req.path === "/") {
    return sensitiveActionLimiter(req, res, next);
  }
  next();
});

router.post(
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
  } else if (status === "cod_pending_settlement") {
    q +=
      " AND o.payment_type = 'cod' AND o.payment_status != 'paid' AND o.status IN ('shipped', 'delivered', 'completed')";
    cq +=
      " AND o.payment_type = 'cod' AND o.payment_status != 'paid' AND o.status IN ('shipped', 'delivered', 'completed')";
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

router.get(
  "/api/orders",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  (req, res) => getOrdersHandler(req, res, "pembeli"),
);
router.get(
  "/api/seller/orders",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES),
  (req, res) => getOrdersHandler(req, res, "seller"),
);
router.get(
  "/api/admin/orders",
  authenticateToken,
  authorizeRoles("admin"),
  (req, res) => getOrdersHandler(req, res, "admin"),
);

router.get("/api/orders/:id", authenticateToken, async (req, res) => {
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

router.patch(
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
        // COD hanya dianggap lunas & cair setelah Admin konfirmasi dana COD masuk Dashboard Komerce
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


router.post(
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

router.post(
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

router.post(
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

router.patch(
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
      if (["shipped", "delivered", "completed", "cancelled", "returned"].includes(order.status)) {
        return res.status(400).json({
          success: false,
          message: "Pesanan sudah dikirim, nomor resi tidak dapat diubah lagi.",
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

router.get("/api/orders/:id/tracking", authenticateToken, async (req, res) => {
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
        } catch (komHistErr) {
          logger.warn("KOMERCE_DELIVERY", "trackHistoryAwb fallback to RajaOngkir", {
            order_id: order.id,
            awb: order.tracking_number,
            error: komHistErr.message,
          });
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

router.post(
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
        if (result.pickup_status === "success") {
          const courierLabel = String(
            result.courier_used || order.shipping_courier || "",
          ).toUpperCase();
          return res.json({
            success: true,
            awb_pending: true,
            message: `Order & Pickup Komerce (${result.komerce_order_no}) BERHASIL dibuat (Status: ${result.order_status || "Dipacking"}). Nomor resi ${courierLabel} sedang diterbitkan oleh ekspedisi — klik tombol lagi beberapa saat lagi untuk sinkronkan resi.`,
            data: result,
          });
        }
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

router.get(
  "/api/orders/:id/label",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    let komerceOrderNo = null;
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
      komerceOrderNo = order.komerce_order_no || null;
      if (req.user.role !== "admin" && order.seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Akses ditolak." });
      }

      let labelUrl = order.shipping_label_url;
      const diskPath = labelUrl
        ? path.join(__dirname, "..", labelUrl.replace(/^\/+/, ""))
        : null;

      if (!labelUrl || (diskPath && !fs.existsSync(diskPath))) {
        if (!order.komerce_order_no) {
          return res.status(400).json({
            success: false,
            message:
              "Label belum tersedia. Klik 'Generate Resi Otomatis' terlebih dahulu.",
          });
        }
        if (!order.tracking_number) {
          let syncedAwb = "";
          try {
            const detail = await komerceDeliveryService.getOrderDetail(
              order.komerce_order_no,
            );
            syncedAwb = String(
              detail?.awb || detail?.cnote || detail?.airway_bill || "",
            ).trim();
          } catch (syncErr) {
            logger.warn(
              "KOMERCE_DELIVERY",
              "Failed checking order detail before printing label",
              {
                order_id: order.id,
                komerce_order_no: order.komerce_order_no,
                error: syncErr.message,
              },
            );
          }
          if (syncedAwb) {
            await db.query(
              "UPDATE orders SET tracking_number = ?, status = CASE WHEN status = 'pending' THEN 'processing' ELSE status END WHERE id = ?",
              [syncedAwb, order.id],
            );
            order.tracking_number = syncedAwb;
          } else {
            return res.status(400).json({
              success: false,
              awb_pending: true,
              message: `Nomor resi (AWB) untuk order ${order.komerce_order_no} belum diterbitkan oleh ekspedisi (${String(order.shipping_courier || "").toUpperCase()}). Cek status order di Dashboard Komerce atau klik 'Sinkronkan Resi' beberapa saat lagi.`,
            });
          }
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
      if (/print label failed/i.test(String(e.message || ""))) {
        return res.status(400).json({
          success: false,
          message: `Label PDF belum dapat dicetak dari Komerce untuk order ${komerceOrderNo || "-"}. Pastikan nomor resi (AWB) sudah terbit di Dashboard Komerce.`,
        });
      }
      res.status(e.statusCode || 500).json({
        success: false,
        message: e.message || "Gagal mengambil label pengiriman.",
      });
    }
  },
);

router.patch(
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

      await conn.query("UPDATE orders SET status = 'completed' WHERE id = ?", [
        order.id,
      ]);
      // Untuk COD, pencairan menunggu konfirmasi Admin bahwa dana COD sudah masuk Dashboard Komerce
      await releaseSellerPayout(conn, { ...order, status: "completed" });
      await conn.commit();

      const msg =
        order.payment_type === "cod" && order.payment_status !== "paid"
          ? "Pesanan diterima! Pencairan COD akan diproses setelah dana COD masuk ke Dashboard Komerce."
          : "Pesanan selesai! Dana bersih (setelah potongan biaya platform) telah dicairkan ke penjual.";

      res.json({
        success: true,
        message: msg,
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

router.post(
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
             escrow_status = 'held_return',
             return_reason = ?,
             return_unboxing_video = COALESCE(NULLIF(?, ''), return_unboxing_video)
         WHERE id = ?`,
        [reason, unboxingVideo, order.id],
      );

      logger.info("ORDER", "Buyer requested return (escrow held)", {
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
          "Pengajuan retur berhasil dikirim! Saldo otomatis ditahan (Escrow) sampai penjual menerima paket retur tanpa banding atau ada keputusan Admin.",
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: e.message || "Gagal mengajukan retur.",
      });
    }
  },
);

// Penjual mengonfirmasi paket retur sudah diterima (tanpa banding) -> baru dana retur cair ke pembeli
router.post(
  "/api/orders/:id/confirm-return-received",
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
      if (!order.return_requested || order.status === "returned") {
        return res.status(400).json({
          success: false,
          message: "Pesanan ini tidak sedang dalam pengajuan retur aktif.",
        });
      }
      if (order.appeal_status === "pending") {
        return res.status(400).json({
          success: false,
          message:
            "Pesanan sedang dalam proses sengketa banding. Saldo tertahan sampai keputusan Admin.",
        });
      }

      const result = await processOrderReturnInternal(order.id, {
        returnShippingCost: order.shipping_cost,
        reason:
          order.return_reason || "Paket retur diterima penjual tanpa banding",
        refundBuyer: true,
        source: "seller_return_received",
      });

      if (!result.ok) {
        return res.status(result.statusCode || 400).json({
          success: false,
          message: result.message || "Gagal memproses penerimaan retur.",
        });
      }

      await db.query(
        "UPDATE orders SET return_received_at = NOW(), return_status = 'approved', escrow_status = 'released_buyer' WHERE id = ?",
        [order.id],
      );

      res.json({
        success: true,
        message:
          "Paket retur dikonfirmasi diterima! Stok telah kembali dan dana retur telah dicairkan ke pembeli.",
        data: result.data,
      });
    } catch (e) {
      res.status(500).json({
        success: false,
        message: e.message || "Gagal mengonfirmasi paket retur diterima.",
      });
    }
  },
);

// Penjual mengajukan banding retur (wajib: foto resi, foto barang dikembalikan, video packing)
router.post(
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
             escrow_status = 'held_dispute',
             appeal_reason = ?,
             appeal_resi_photo = ?,
             appeal_item_photo = ?,
             appeal_packing_video = ?,
             appeal_submitted_at = NOW(),
             appeal_admin_note = NULL
         WHERE id = ?`,
        [reason, resiPhoto, itemPhoto, packingVideo, order.id],
      );

      logger.info("ORDER", "Seller submitted return appeal (escrow held dispute)", {
        order_id: order.id,
        order_number: order.order_number,
        seller_id: req.user.id,
      });

      res.json({
        success: true,
        message:
          "Banding sengketa berhasil diajukan! Saldo tetap tertahan sampai ada keputusan ACC / Tolak dari Admin.",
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
router.post(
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
               escrow_status = 'released_seller',
               appeal_admin_note = ?,
               appeal_resolved_at = NOW()
           WHERE id = ?`,
          [adminNote || "Banding penjual disetujui (ACC) oleh admin.", order.id],
        );

        // Jika pesanan sudah selesai/terkirim & sudah lunas, cairkan saldo penjualan ke penjual
        if (
          ["delivered", "completed"].includes(order.status) &&
          order.payment_status === "paid"
        ) {
          await releaseSellerPayout(conn, {
            ...order,
            return_requested: 0,
            escrow_status: "released_seller",
            appeal_status: "approved",
          });
        }
      } else {
        // Tolak Banding: menangkan pembeli -> retur disetujui & dana retur dicairkan ke pembeli
        await conn.query(
          `UPDATE orders
           SET appeal_status = 'rejected',
               return_status = 'approved',
               appeal_admin_note = ?,
               appeal_resolved_at = NOW()
           WHERE id = ?`,
          [adminNote || "Banding penjual ditolak oleh admin.", order.id],
        );
      }

      await conn.commit();

      if (decision === "rejected" && order.status !== "returned" && !order.return_fee_charged) {
        try {
          await processOrderReturnInternal(order.id, {
            returnShippingCost: order.shipping_cost,
            reason:
              adminNote ||
              order.return_reason ||
              "Banding penjual ditolak Admin — retur disetujui",
            refundBuyer: true,
            source: "admin_reject_appeal",
          });
        } catch (retErr) {
          logger.warn("ORDER", "Auto return after reject appeal failed", {
            order_id: order.id,
            error: retErr.message,
          });
        }
      }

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
              ? `Banding penjual di-ACC! Biaya retur Rp ${Math.round(refundedSellerCost).toLocaleString("id-ID")} dikembalikan & dana dilepas ke penjual.`
              : "Banding penjual di-ACC! Sengketa selesai dan dana dilepas ke penjual."
            : "Banding penjual ditolak! Retur disetujui, stok kembali, dan dana retur dicairkan ke pembeli.",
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
router.post(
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

// Admin mengonfirmasi dana COD sudah masuk Dashboard Komerce -> tandai Lunas & cairkan saldo ke Seller
router.post(
  "/api/admin/orders/:id/confirm-cod-settled",
  authenticateToken,
  authorizeRoles("admin"),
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
          .json({ success: false, message: "Pesanan tidak ditemukan." });
      }
      const order = orders[0];
      if (order.payment_type !== "cod") {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Pesanan ini bukan metode pembayaran COD.",
        });
      }
      if (["cancelled", "returned"].includes(order.status)) {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Pesanan yang dibatalkan atau diretur tidak dapat dilunasi.",
        });
      }
      if (order.payment_status === "paid" && order.seller_payout_status === "released") {
        await conn.rollback();
        return res.status(400).json({
          success: false,
          message: "Dana COD pesanan ini sudah dikonfirmasi lunas & dicairkan.",
        });
      }

      const nextStatus =
        order.status === "delivered" || order.status === "shipped"
          ? "completed"
          : order.status;

      await conn.query(
        "UPDATE orders SET payment_status = 'paid', paid_at = COALESCE(paid_at, NOW()), status = ? WHERE id = ?",
        [nextStatus, order.id],
      );

      await releaseSellerPayout(conn, {
        ...order,
        payment_status: "paid",
        status: nextStatus,
      });

      await conn.commit();
      logger.info("PAYOUT", "Admin confirmed COD settled in Komerce Dashboard", {
        order_id: order.id,
        order_number: order.order_number,
        admin_id: req.user.id,
      });

      res.json({
        success: true,
        message:
          "Dana COD dikonfirmasi masuk Dashboard Komerce (Lunas) & saldo bersih telah dicairkan ke penjual!",
      });
    } catch (e) {
      await conn.rollback();
      res.status(500).json({
        success: false,
        message: e.message || "Gagal mengonfirmasi pelunasan COD.",
      });
    } finally {
      conn.release();
    }
  },
);

module.exports = router;
