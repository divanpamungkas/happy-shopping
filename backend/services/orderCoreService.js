const db = require("../config/db");
const { uploadDir } = require("../config/upload");
const logger = require("../utils/logger");
const dokuService = require("./dokuService");
const komerceDeliveryService = require("./komerceDeliveryService");
const { getPlatformFeePercent, recordBalance } = require("../utils/helpers");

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
      "SELECT `value` as setting_value FROM settings WHERE `key` = ? LIMIT 1",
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
  // Escrow guard: tahan pencairan ke penjual selama ada pengajuan retur atau sengketa banding aktif!
  if (
    Boolean(order.return_requested) ||
    ["held_return", "held_dispute"].includes(order.escrow_status) ||
    order.appeal_status === "pending"
  ) {
    return;
  }

  // COD lokal tanpa ekspedisi (kurir toko / ketemuan langsung): uang sudah di tangan seller, tidak perlu payout dari sistem.
  // COD via ekspedisi Komerce (JNE/SiCepat/ID Express/SAP): pencairan ke Saldo Seller HANYA setelah Admin konfirmasi dana COD masuk Dashboard Komerce (payment_status = 'paid').
  if (order.payment_type === "cod" && !isExpeditionCod(order)) {
    return;
  }

  if (order.payment_status !== "paid") {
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
           return_status = 'approved',
           escrow_status = 'released_buyer',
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
      // Untuk COD, payment_status tetap 'unpaid' sampai Admin konfirmasi dana COD masuk Dashboard Komerce
      await conn.query(
        "UPDATE orders SET status = 'delivered' WHERE id = ?",
        [orderId],
      );
      await releaseSellerPayout(conn, { ...locked[0], status: "delivered" });
      logger.info("SHIPPING", `Order auto-marked DELIVERED (${source})`, {
        order_id: orderId,
        order_number: locked[0].order_number,
        payment_type: locked[0].payment_type,
        payment_status: locked[0].payment_status,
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
         AND status IN ('pending', 'processing', 'shipped')
         AND return_fee_charged = 0
       ORDER BY id DESC
       LIMIT 25`,
    );
    for (const ord of activeOrders) {
      try {
        const detail = await komerceDeliveryService.getOrderDetail(ord.komerce_order_no);
        const detailAwb = String(detail?.awb || "").trim();
        if (detailAwb && !ord.tracking_number) {
          await db.query(
            "UPDATE orders SET tracking_number = ? WHERE id = ? AND (tracking_number IS NULL OR tracking_number = '')",
            [detailAwb, ord.id],
          );
          ord.tracking_number = detailAwb;
        }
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

    // Jika order Komerce SUDAH pernah dibuat (misal J&T menerbitkan AWB asinkron),
    // JANGAN buat order duplikat! Cek detail / request pickup ulang saja.
    if (order.komerce_order_no && !order.tracking_number) {
      const detail = await komerceDeliveryService.getOrderDetail(
        order.komerce_order_no,
      );
      let kStatus = String(detail?.order_status || "").trim();
      let awb = String(detail?.awb || "").trim();
      let pickupStatus =
        /dipacking|pickup|picked|dikirim|terkirim|selesai|delivered/i.test(kStatus)
          ? "success"
          : "pending";

      if (!awb && /diajukan/i.test(kStatus)) {
        const { pickupDate, pickupTime } = komerceDeliveryService.getWibDates();
        const pickup = await komerceDeliveryService.requestPickup({
          orderNo: order.komerce_order_no,
          pickupDate,
          pickupTime,
          pickupVehicle: "Motor",
        });
        awb = String(pickup?.awb || "").trim();
        pickupStatus = pickup?.status || (awb ? "success" : "pending");
        if (pickupStatus === "success") kStatus = "Dipacking";
      }

      let labelUrl = order.shipping_label_url || null;
      if (awb) {
        try {
          const label = await komerceDeliveryService.printLabel(
            order.komerce_order_no,
            {
              page: "page_5",
              orderNumber: order.order_number,
              uploadDir,
            },
          );
          labelUrl = label.publicUrl || labelUrl;
        } catch (labelErr) {
          logger.warn("KOMERCE_DELIVERY", "Print label failed while syncing existing order", {
            order_number: order.order_number,
            komerce_order_no: order.komerce_order_no,
            error: labelErr.message,
          });
        }

        await db.query(
          `UPDATE orders
           SET tracking_number = COALESCE(?, tracking_number),
               shipping_label_url = COALESCE(?, shipping_label_url),
               status = CASE WHEN status = 'pending' AND payment_status = 'paid' THEN 'processing' ELSE status END
           WHERE id = ?`,
          [awb, labelUrl, order.id],
        );
      }

      logger.info("KOMERCE_DELIVERY", `Synced existing Komerce order (${triggerSource})`, {
        order_id: order.id,
        order_number: order.order_number,
        komerce_order_no: order.komerce_order_no,
        order_status: kStatus,
        pickup_status: pickupStatus,
        tracking_number: awb || null,
      });

      return {
        skipped: false,
        synced_existing: true,
        komerce_order_no: order.komerce_order_no,
        tracking_number: awb || null,
        shipping_label_url: labelUrl,
        pickup_status: pickupStatus,
        order_status: kStatus || "Dipacking",
        courier_used: detail?.shipping || order.shipping_courier,
        service_used: detail?.shipping_type || order.shipping_service,
        mode: komerceDeliveryService.getConfig().mode,
        sandbox_fallback: false,
      };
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


module.exports = {
  DEFAULT_COURIER_TRACKING_URLS,
  resolveCourierTrackingUrl,
  inflightOrders,
  inflightDokuCreates,
  inflightWithdraws,
  deductOrderStock,
  restockOrderStock,
  isExpeditionCod,
  releaseSellerPayout,
  isReturnedStatus,
  isDeliveredStatus,
  isInTransitStatus,
  processOrderReturnInternal,
  markOrderDeliveredInternal,
  syncActiveKomerceShipments,
  autoGenerateShipmentForOrder,
  syncDokuPaymentStatus,
  autoSaveBuyerAddress,
};
