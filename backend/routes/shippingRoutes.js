const express = require("express");
const db = require("../config/db");
const logger = require("../utils/logger");
const cache = require("../middlewares/cache");
const rajaOngkirService = require("../services/rajaOngkirService");
const komerceDeliveryService = require("../services/komerceDeliveryService");
const { getDefaultShippingOrigin } = require("../utils/helpers");
const {
  isReturnedStatus,
  isDeliveredStatus,
  isInTransitStatus,
  processOrderReturnInternal,
  markOrderDeliveredInternal,
} = require("../services/orderCoreService");

const router = express.Router();

router.get("/api/shipping/provinces", async (req, res) => {
  try {
    const cached = cache.get("ship:provinces");
    if (cached) return res.json({ success: true, data: cached });
    const data = await rajaOngkirService.getProvinces();
    cache.set("ship:provinces", data, 3600);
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

router.get("/api/shipping/cities", async (req, res) => {
  try {
    const { province_id } = req.query;
    const key = `ship:cities:${province_id || "all"}`;
    const cached = cache.get(key);
    if (cached) return res.json({ success: true, data: cached });
    const data = await rajaOngkirService.getCities(province_id);
    cache.set(key, data, 3600);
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

router.get("/api/shipping/districts", async (req, res) => {
  try {
    const { city_id } = req.query;
    if (!city_id) {
      return res
        .status(400)
        .json({ success: false, message: "city_id wajib diisi." });
    }
    const key = `ship:districts:${city_id}`;
    const cached = cache.get(key);
    if (cached) return res.json({ success: true, data: cached });
    const data = await rajaOngkirService.getDistricts(city_id);
    cache.set(key, data, 3600);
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

router.get("/api/shipping/destination", async (req, res) => {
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

router.get("/api/shipping/sellers-info", async (req, res) => {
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

router.post("/api/shipping/cost", async (req, res) => {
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
              if (u.includes("SPX") || u.includes("SHOPEE")) return "spx";
              if (u.includes("LION")) return "lion";
              if (u.includes("NINJA")) return "ninja";
              return u.toLowerCase();
            };

            const dedupMap = new Map();
            for (const t of komTariffs) {
              const code = mapCourierCode(t.shipping_name);
              const svc = t.service_name || "REG";
              // COD: kurir menagih grand_total Komerce (ongkir kotor), jadi pembeli harus melihat ongkir kotor.
              // Non-COD: pakai ongkir net (setelah cashback) agar lebih murah.
              const cost = Math.round(
                Number(
                  is_cod
                    ? t.shipping_cost ?? t.shipping_cost_net
                    : t.shipping_cost_net ?? t.shipping_cost,
                ) || 0,
              );
              if (cost <= 0) continue;
              const isCargo = /TRUCK|JTR|GOKIL|CARGO|DRG/i.test(svc);
              const key = `${code}:${String(svc).toUpperCase()}`;
              const prev = dedupMap.get(key);
              if (!prev || cost < prev.cost) {
                dedupMap.set(key, {
                  code,
                  name: t.shipping_name || code.toUpperCase(),
                  service: svc,
                  description: isCargo
                    ? `${t.shipping_name} Kargo / Truck (${svc})`
                    : `${t.shipping_name} ${svc}`,
                  cost,
                  etd: t.etd || "-",
                  is_cod: Boolean(t.is_cod),
                });
              }
            }
            const mapped = Array.from(dedupMap.values()).sort(
              (a, b) => a.cost - b.cost,
            );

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

    // Simpan AWB asinkron dari webhook jika sebelumnya masih kosong (misal J&T)
    if (awb && !order.tracking_number) {
      await db.query(
        "UPDATE orders SET tracking_number = ? WHERE id = ? AND (tracking_number IS NULL OR tracking_number = '')",
        [awb, order.id],
      );
      order.tracking_number = awb;
      action = "awb_synced";
    }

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

router.post("/api/shipping/komerce/webhook", handleKomerceShippingWebhook);
router.post("/api/shipping/webhook", handleKomerceShippingWebhook);

// Pembeli mengajukan komplain/retur barang (salah kirim, rusak, tidak sesuai deskripsi, dll)

module.exports = router;
