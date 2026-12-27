const fs = require("fs");
const path = require("path");
const logger = require("../utils/logger");

const SANDBOX_BASE_URL = "https://api-sandbox.collaborator.komerce.id";
const PRODUCTION_BASE_URL = "https://api.collaborator.komerce.id";
const SANDBOX_FALLBACK_ORIGIN_ID = 17582; // Setiabudi, Jakarta Selatan (aktif di Komerce Sandbox JNE pickup)
const REQUEST_TIMEOUT_MS = 20000;

const getConfig = () => {
  const apiKey = (process.env.KOMERCE_DELIVERY_API_KEY || "").trim();
  const mode = (process.env.KOMERCE_DELIVERY_MODE || "sandbox")
    .trim()
    .toLowerCase();
  const baseUrl = (
    process.env.KOMERCE_DELIVERY_BASE_URL ||
    (mode === "production" ? PRODUCTION_BASE_URL : SANDBOX_BASE_URL)
  )
    .trim()
    .replace(/\/+$/, "");
  const brandName = (
    process.env.KOMERCE_BRAND_NAME ||
    process.env.DOKU_MERCHANT_NAME ||
    "Happy Shopping"
  ).trim();
  const defaultOriginId = parseInt(
    process.env.KOMERCE_DEFAULT_ORIGIN_ID || "2418",
    10,
  );
  const sandboxFallback =
    mode === "sandbox" &&
    String(process.env.KOMERCE_SANDBOX_FALLBACK || "true").toLowerCase() !==
      "false";

  return {
    apiKey,
    mode,
    isSandbox: mode !== "production",
    baseUrl,
    brandName,
    defaultOriginId: Number.isFinite(defaultOriginId) ? defaultOriginId : 2418,
    sandboxFallback,
  };
};

const isConfigured = () => Boolean(getConfig().apiKey);

const sanitizePhone = (phone, fallback = "081234567890") => {
  let digits = String(phone || "").replace(/\D/g, "");
  if (!digits || digits.length < 9) return fallback;
  if (digits.startsWith("62")) digits = "0" + digits.slice(2);
  else if (digits.startsWith("8")) digits = "0" + digits;
  else if (!digits.startsWith("0")) digits = "0" + digits;
  return digits.slice(0, 15);
};

const sanitizeText = (text, fallback = "-") => {
  const cleaned = String(text || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^a-zA-Z0-9\s,./()\-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || fallback;
};

const getWibDates = () => {
  const nowUtc = Date.now();
  const wibNow = new Date(nowUtc + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");

  const formatDate = (d) =>
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

  const orderDate = formatDate(wibNow);

  // Komerce mewajibkan pickup_time minimal 90 menit ke depan (WIB)
  const pickupTarget = new Date(wibNow.getTime() + 150 * 60 * 1000);
  const hourWib = pickupTarget.getUTCHours();

  let pickupDate;
  let pickupTime;
  if (hourWib >= 9 && hourWib <= 16) {
    pickupDate = formatDate(pickupTarget);
    pickupTime = `${pad(hourWib)}:${pad(pickupTarget.getUTCMinutes())}:00`;
  } else {
    const tomorrowWib = new Date(wibNow.getTime() + 24 * 60 * 60 * 1000);
    pickupDate = formatDate(tomorrowWib);
    pickupTime = "10:00:00";
  }

  return { orderDate, pickupDate, pickupTime };
};

const normalizeCourierCode = (courier) => {
  const c = String(courier || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!c) return "JNE";
  if (c.includes("JNT") || c === "JT") return "JNT";
  if (c.includes("SICEPAT")) return "SICEPAT";
  if (c.includes("JNE")) return "JNE";
  if (c.includes("NINJA")) return "NINJA";
  if (c.includes("ANTERAJA")) return "ANTERAJA";
  if (c.includes("IDEXPRESS") || c === "IDE" || c.includes("IDTRUCK") || c === "TRUCK") return "IDEXPRESS";
  if (c.includes("SPX") || c.includes("SHOPEE")) return "SPX";
  if (c.includes("SAP")) return "SAP";
  if (c.includes("LION")) return "LION";
  return c;
};

const komerceRequest = async (method, endpoint, { params, body } = {}) => {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    const err = new Error(
      "KOMERCE_DELIVERY_API_KEY belum dikonfigurasi di backend/.env",
    );
    err.statusCode = 500;
    throw err;
  }

  let url = `${cfg.baseUrl}${endpoint}`;
  if (params && Object.keys(params).length) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== "") {
        qs.append(k, String(v));
      }
    }
    const queryStr = qs.toString();
    if (queryStr) url += `?${queryStr}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method,
      headers: {
        "x-api-key": cfg.apiKey,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }

    if (!res.ok) {
      const msg =
        json?.meta?.message ||
        (typeof json?.data === "string" ? json.data : null) ||
        `Komerce Delivery HTTP ${res.status}`;
      logger.error("KOMERCE_DELIVERY", `${method} ${endpoint} failed`, {
        status: res.status,
        mode: cfg.mode,
        response: json,
      });
      const err = new Error(msg);
      err.statusCode = res.status >= 400 && res.status < 500 ? 400 : 502;
      err.details = json;
      throw err;
    }

    return json;
  } catch (err) {
    if (err.name === "AbortError") {
      const timeoutErr = new Error(
        "Timeout menghubungi API Komerce Shipping Delivery.",
      );
      timeoutErr.statusCode = 504;
      logger.error("KOMERCE_DELIVERY", `${method} ${endpoint} timeout`, {
        mode: cfg.mode,
      });
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
};

const searchDestination = async (keyword) => {
  const clean = String(keyword || "").trim();
  if (!clean || clean.length < 2) return [];
  const res = await komerceRequest("GET", "/tariff/api/v1/destination/search", {
    params: { keyword: clean },
  });
  return Array.isArray(res?.data) ? res.data : [];
};

const resolveDestinationId = async ({ label, address, fallbackId }) => {
  const candidates = [];

  if (address) {
    const cleanedAddr = String(address);
    const kecMatch = cleanedAddr.match(/kec[.,\s]+([a-zA-Z\s]{3,30})/i);
    if (kecMatch) {
      const kecName = kecMatch[1]
        .replace(/\s+(?:kota|kab|kabupaten|prov|provinsi|rt|rw)\b.*$/i, "")
        .trim();
      if (kecName.length >= 3) candidates.push(kecName);
    }
  }

  if (label) {
    const parts = String(label)
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    if (parts.length >= 2) candidates.push(`${parts[0]} ${parts[1]}`);
    for (const p of parts) candidates.push(p);
  }

  if (address) {
    const cleanedAddr = String(address);
    const kotaMatch = cleanedAddr.match(/(?:kota|kab\.?)\s*([a-zA-Z\s]{3,25})/i);
    if (kotaMatch) candidates.push(kotaMatch[1].trim());
    const addrParts = cleanedAddr
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    for (let i = addrParts.length - 1; i >= 0; i--) {
      if (!/^\d/.test(addrParts[i])) candidates.push(addrParts[i]);
    }
  }

  const isValidSubdistrict = (item) => {
    const sub = String(item?.subdistrict_name || "").trim();
    return Boolean(sub && sub !== "-" && sub.toLowerCase() !== "null");
  };

  const upperContext = `${label || ""} ${address || ""}`.toUpperCase();
  const seen = new Set();
  let fallbackDummyId = null;

  for (const kw of candidates) {
    const key = kw.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    try {
      const list = await searchDestination(kw);
      if (list.length > 0) {
        // Komerce kadang mengembalikan baris dummy subdistrict_name: "-" (contoh ID 2373) yang tidak didukung J&T/SPX/Lion.
        // Selalu utamakan baris dengan subdistrict valid!
        const validList = list.filter(isValidSubdistrict);
        const pool = validList.length > 0 ? validList : list;

        if (upperContext.trim()) {
          const scored = pool
            .map((item) => {
              const sub = String(item.subdistrict_name || "").toUpperCase();
              const dist = String(item.district_name || "").toUpperCase();
              const city = String(item.city_name || "").toUpperCase();
              let score = 0;
              if (sub && sub !== "-" && upperContext.includes(sub)) score += 4;
              if (dist && dist !== "-" && upperContext.includes(dist)) score += 3;
              if (city && city !== "-" && upperContext.includes(city)) score += 2;
              if (isValidSubdistrict(item)) score += 1;
              return { item, score };
            })
            .sort((a, b) => b.score - a.score);

          if (scored[0]?.score >= 3 && scored[0]?.item?.id) {
            return Number(scored[0].item.id);
          }
        }

        if (validList.length > 0 && validList[0]?.id) {
          return Number(validList[0].id);
        }
        if (!fallbackDummyId && list[0]?.id) {
          fallbackDummyId = Number(list[0].id);
        }
      }
    } catch (e) {
      logger.warn("KOMERCE_DELIVERY", "Destination search keyword failed", {
        keyword: kw,
        error: e.message,
      });
    }
  }

  return fallbackDummyId || (fallbackId ? Number(fallbackId) : null);
};

const calculateTariff = async ({
  shipperDestinationId,
  receiverDestinationId,
  weightKg = 1,
  itemValue = 50000,
  isCod = false,
}) => {
  const safeWeight = Math.max(0.1, Number(weightKg) || 1);
  const safeValue = Math.max(1000, Math.round(Number(itemValue) || 50000));
  const res = await komerceRequest("GET", "/tariff/api/v1/calculate", {
    params: {
      shipper_destination_id: shipperDestinationId,
      receiver_destination_id: receiverDestinationId,
      weight: safeWeight,
      item_value: safeValue,
      cod: isCod ? "yes" : "no",
    },
  });
  const data = res?.data || {};
  return [
    ...(Array.isArray(data.calculate_reguler) ? data.calculate_reguler : []),
    ...(Array.isArray(data.calculate_cargo) ? data.calculate_cargo : []),
    ...(Array.isArray(data.calculate_instant) ? data.calculate_instant : []),
  ];
};

const pickMatchingTariff = (
  tariffs,
  desiredCourier,
  desiredService,
  { allowCourierFallback = false } = {},
) => {
  if (!Array.isArray(tariffs) || !tariffs.length) return null;
  const targetCourier = normalizeCourierCode(desiredCourier);
  const targetService = String(desiredService || "")
    .trim()
    .toUpperCase();

  const sameCourier = tariffs.filter(
    (t) => normalizeCourierCode(t.shipping_name) === targetCourier,
  );
  if (sameCourier.length) {
    if (targetService) {
      const exactService = sameCourier.find((t) => {
        const svc = String(t.service_name || "").toUpperCase();
        return (
          svc === targetService ||
          svc.startsWith(targetService) ||
          targetService.startsWith(svc)
        );
      });
      if (exactService) return exactService;
    }
    return sameCourier[0];
  }

  return allowCourierFallback ? tariffs[0] : null;
};

const storeOrder = async (payload) => {
  const res = await komerceRequest("POST", "/order/api/v1/orders/store", {
    body: payload,
  });
  logger.info("KOMERCE_DELIVERY", "Order stored in Komerce", {
    order_no: res?.data?.order_no,
    order_id: res?.data?.order_id,
    shipping: payload.shipping,
    shipping_type: payload.shipping_type,
  });
  return res?.data || null;
};

const requestPickup = async ({
  orderNo,
  pickupDate,
  pickupTime,
  pickupVehicle = "Motor",
}) => {
  const res = await komerceRequest("POST", "/order/api/v1/pickup/request", {
    body: {
      pickup_date: pickupDate,
      pickup_time: pickupTime,
      pickup_vehicle: pickupVehicle,
      orders: [{ order_no: orderNo }],
    },
  });

  const item = Array.isArray(res?.data) ? res.data[0] : res?.data;
  logger.info("KOMERCE_DELIVERY", "Pickup requested", {
    order_no: orderNo,
    status: item?.status,
    awb: item?.awb || "",
    pickupDate,
    pickupTime,
  });
  return item || null;
};

const getOrderDetail = async (orderNo) => {
  const res = await komerceRequest("GET", "/order/api/v1/orders/detail", {
    params: { order_no: orderNo },
  });
  return res?.data || null;
};

const cancelOrder = async (orderNo) => {
  const cleanOrderNo = String(orderNo || "").trim();
  if (!cleanOrderNo) {
    throw new Error("order_no wajib diisi untuk membatalkan pesanan Komerce.");
  }
  const res = await komerceRequest("PUT", "/order/api/v1/orders/cancel", {
    body: { order_no: cleanOrderNo },
  });
  logger.info("KOMERCE_DELIVERY", "Order cancelled in Komerce", {
    order_no: cleanOrderNo,
    response: res?.meta || res,
  });
  return res?.data ?? res?.meta ?? null;
};

const trackHistoryAwb = async ({ shipping, airwayBill }) => {
  const courier = normalizeCourierCode(shipping);
  const res = await komerceRequest(
    "GET",
    "/order/api/v1/orders/history-airway-bill",
    {
      params: { shipping: courier, airway_bill: String(airwayBill || "").trim() },
    },
  );
  const data = res?.data || {};
  const history = Array.isArray(data.history) ? data.history : [];
  const lastStatus = String(data.last_status || "").trim();
  const delivered =
    lastStatus.toUpperCase().includes("DELIVERED") ||
    lastStatus.toUpperCase().includes("TERKIRIM") ||
    lastStatus.toUpperCase().includes("DITERIMA");

  return {
    delivered,
    status: lastStatus || (delivered ? "DELIVERED" : "ON PROCESS"),
    summary: {
      courier_name: courier,
      waybill_number: data.airway_bill || airwayBill,
      status: lastStatus,
    },
    delivery_status: {
      status: lastStatus,
    },
    manifest: history.map((h) => ({
      date: h.desc_date || h.date || "",
      time: h.time || "",
      description: h.desc || h.description || h.status || "",
      location: h.location || "",
    })),
  };
};

const printLabel = async (orderNo, { page = "page_5", orderNumber, uploadDir } = {}) => {
  const res = await komerceRequest("POST", "/order/api/v1/orders/print-label", {
    params: { page, order_no: orderNo },
  });

  const data = res?.data || {};
  const base64Pdf = data.base_64 || data.base64 || "";
  let savedPublicPath = null;

  if (base64Pdf && uploadDir) {
    const labelsDir = path.join(uploadDir, "labels");
    if (!fs.existsSync(labelsDir)) {
      fs.mkdirSync(labelsDir, { recursive: true });
    }
    const safeName = String(orderNumber || orderNo).replace(/[^a-zA-Z0-9_-]/g, "");
    const fileName = `label-${safeName}.pdf`;
    const filePath = path.join(labelsDir, fileName);
    fs.writeFileSync(filePath, Buffer.from(base64Pdf, "base64"));
    savedPublicPath = `/uploads-happy-shopping/labels/${fileName}`;
  }

  logger.info("KOMERCE_DELIVERY", "Shipping label generated", {
    order_no: orderNo,
    savedPublicPath,
    hasBase64: Boolean(base64Pdf),
  });

  return {
    publicUrl: savedPublicPath,
    remotePath: data.path || null,
    base64: base64Pdf || null,
  };
};

const buildStorePayload = ({
  order,
  seller,
  items,
  shipperDestId,
  receiverDestId,
  tariff,
  orderDate,
  brandName,
}) => {
  const isCod = Boolean(order.shipping_cod) || order.payment_type === "cod";
  const productTotal = Math.max(
    1000,
    Math.round(Number(order.product_total || order.total_amount || 10000)),
  );
  const shipCost = Math.round(
    Number(tariff?.shipping_cost || order.shipping_cost || 10000),
  );
  const serviceFee = Math.round(Number(tariff?.service_fee || 0));
  const tariffGrandTotal = Math.round(Number(tariff?.grandtotal || 0));
  // Sesuai validasi Komerce UAT: grand_total & cod_value harus sama dengan hasil calculate (termasuk service_fee COD) dan >= shipping_cost
  const grandTotal =
    tariffGrandTotal >= shipCost
      ? tariffGrandTotal
      : productTotal + shipCost + (isCod ? serviceFee : 0);

  const orderDetails = (items && items.length ? items : [
    {
      product_name: `Pesanan ${order.order_number}`,
      variant_name: "Default",
      price: productTotal,
      quantity: 1,
      weight: 500,
    },
  ]).map((it) => {
    const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
    const unitPrice = Math.max(100, Math.round(Number(it.price) || productTotal));
    const unitWeight = Math.max(100, parseInt(it.weight, 10) || 500);
    return {
      product_name: sanitizeText(it.product_name, "Produk").slice(0, 80),
      product_variant_name: sanitizeText(
        [it.model, it.variant_name].filter(Boolean).join(" "),
        "Standard",
      ).slice(0, 60),
      product_price: unitPrice,
      product_weight: unitWeight,
      product_width: 10,
      product_height: 10,
      product_length: 10,
      qty,
      subtotal: unitPrice * qty,
    };
  });

  return {
    order_date: orderDate,
    brand_name: sanitizeText(brandName, "Happy Shopping").slice(0, 50),
    shipper_name: sanitizeText(
      seller?.store_name || seller?.name,
      "Toko Happy Shopping",
    ).slice(0, 60),
    shipper_phone: sanitizePhone(seller?.phone, "081234567890"),
    shipper_destination_id: Number(shipperDestId),
    shipper_address: sanitizeText(
      seller?.store_address || seller?.store_origin_label,
      "Indonesia",
    ).slice(0, 200),
    shipper_email: seller?.email || "seller@happyshoppingindo.com",
    receiver_name: sanitizeText(order.recipient_name, "Pembeli").slice(0, 60),
    receiver_phone: sanitizePhone(order.recipient_phone, "081298765432"),
    receiver_destination_id: Number(receiverDestId),
    receiver_address: sanitizeText(
      [order.shipping_address, order.destination_label].filter(Boolean).join(", "),
      "Indonesia",
    ).slice(0, 200),
    shipping: tariff.shipping_name,
    shipping_type: tariff.service_name,
    payment_method: isCod ? "COD" : "BANK TRANSFER",
    shipping_cost: shipCost,
    shipping_cashback: Math.round(Number(tariff.shipping_cashback || 0)),
    service_fee: serviceFee,
    additional_cost: 0,
    grand_total: grandTotal,
    cod_value: isCod ? grandTotal : 0,
    insurance_value: 0,
    order_details: orderDetails,
  };
};

const createAutomaticShipment = async ({ order, seller, items, uploadDir }) => {
  const cfg = getConfig();
  if (!cfg.apiKey) {
    throw new Error("KOMERCE_DELIVERY_API_KEY belum diset di backend/.env");
  }

  const isCod = Boolean(order.shipping_cod) || order.payment_type === "cod";
  const totalWeightGram = (items || []).reduce(
    (sum, it) => sum + Math.max(100, parseInt(it.weight, 10) || 500) * (parseInt(it.quantity, 10) || 1),
    0,
  );
  const weightKg = Math.max(1, Math.ceil(totalWeightGram / 1000));
  const itemValue = Math.max(
    1000,
    Math.round(Number(order.product_total || order.total_amount || 50000)),
  );

  let shipperDestId = await resolveDestinationId({
    label: seller?.store_origin_label || seller?.store_district_name || seller?.store_city_name,
    address: seller?.store_address,
    fallbackId: cfg.defaultOriginId,
  });

  let receiverDestId = await resolveDestinationId({
    label: order.destination_label,
    address: order.shipping_address,
    fallbackId: 17582,
  });

  if (!shipperDestId || !receiverDestId) {
    throw new Error(
      "Gagal memetakan alamat asal/tujuan ke ID subdistrict Komerce Delivery.",
    );
  }

  const { orderDate, pickupDate, pickupTime } = getWibDates();

  const attemptBooking = async ({ originId, destId, courier, service }) => {
    const tariffs = await calculateTariff({
      shipperDestinationId: originId,
      receiverDestinationId: destId,
      weightKg,
      itemValue,
      isCod,
    });
    const chosenTariff = pickMatchingTariff(tariffs, courier, service, {
      allowCourierFallback: cfg.sandboxFallback,
    });
    if (!chosenTariff) {
      throw new Error(
        `Layanan ekspedisi ${normalizeCourierCode(courier)} tidak tersedia di Komerce untuk rute ${originId} -> ${destId}.`,
      );
    }

    const payload = buildStorePayload({
      order,
      seller,
      items,
      shipperDestId: originId,
      receiverDestId: destId,
      tariff: chosenTariff,
      orderDate,
      brandName: cfg.brandName,
    });

    const stored = await storeOrder(payload);
    const komerceOrderNo = stored?.order_no;
    if (!komerceOrderNo) {
      throw new Error("Komerce tidak mengembalikan order_no saat membuat order.");
    }

    const pickup = await requestPickup({
      orderNo: komerceOrderNo,
      pickupDate,
      pickupTime,
      pickupVehicle: "Motor",
    });

    let awb = String(pickup?.awb || "").trim();
    const pickupOk = pickup?.status === "success" || Boolean(awb);

    if (!awb && pickupOk) {
      try {
        const detail = await getOrderDetail(komerceOrderNo);
        awb = String(detail?.awb || "").trim();
      } catch (e) {
        logger.warn("KOMERCE_DELIVERY", "Failed fetching order detail for AWB", {
          komerceOrderNo,
          error: e.message,
        });
      }
    }

    return {
      komerceOrderNo,
      awb,
      pickupStatus: pickup?.status || (awb ? "success" : "failed"),
      courierUsed: chosenTariff.shipping_name,
      serviceUsed: chosenTariff.service_name,
    };
  };

  let result = null;
  let primaryError = null;
  try {
    result = await attemptBooking({
      originId: shipperDestId,
      destId: receiverDestId,
      courier: order.shipping_courier || "JNE",
      service: order.shipping_service || "REG",
    });
  } catch (err) {
    primaryError = err;
    if (!cfg.sandboxFallback) {
      throw err;
    }
    logger.warn(
      "KOMERCE_DELIVERY",
      "Primary Sandbox booking failed; retrying with Sandbox JNE fallback",
      {
        order_number: order.order_number,
        original_courier: order.shipping_courier,
        original_service: order.shipping_service,
        original_origin: shipperDestId,
        error: err.message,
      },
    );
  }
  let sandboxFallbackUsed = false;

  // Di Komerce Sandbox, pickup + AWB hanya disimulasikan untuk JNE & origin Jabodetabek.
  // Di Production, fallback ini TIDAK pernah berjalan (selalu pakai kurir & alamat asli).
  if ((!result || !result.awb) && cfg.sandboxFallback) {
    if (result && !result.awb) {
      logger.warn(
        "KOMERCE_DELIVERY",
        "Sandbox pickup returned no AWB for courier/origin; retrying with Sandbox JNE fallback",
        {
          order_number: order.order_number,
          original_order_no: result.komerceOrderNo,
          original_courier: result.courierUsed,
          original_origin: shipperDestId,
        },
      );
    }
    const fallbackResult = await attemptBooking({
      originId: SANDBOX_FALLBACK_ORIGIN_ID,
      destId: receiverDestId,
      courier: "JNE",
      service: "REG",
    });
    if (fallbackResult.awb || !result) {
      result = fallbackResult;
      sandboxFallbackUsed = true;
    }
  }

  if (!result) {
    throw primaryError || new Error("Gagal membuat pengiriman di Komerce.");
  }

  let labelUrl = null;
  if (result.awb) {
    try {
      const label = await printLabel(result.komerceOrderNo, {
        page: "page_5",
        orderNumber: order.order_number,
        uploadDir,
      });
      labelUrl = label.publicUrl;
    } catch (e) {
      logger.warn("KOMERCE_DELIVERY", "Auto print-label failed (will retry on demand)", {
        order_number: order.order_number,
        komerce_order_no: result.komerceOrderNo,
        error: e.message,
      });
    }
  }

  return {
    komerce_order_no: result.komerceOrderNo,
    tracking_number: result.awb || null,
    shipping_label_url: labelUrl,
    pickup_status: result.pickupStatus,
    courier_used: result.courierUsed,
    service_used: result.serviceUsed,
    mode: cfg.mode,
    sandbox_fallback: sandboxFallbackUsed,
  };
};

module.exports = {
  getConfig,
  isConfigured,
  getWibDates,
  searchDestination,
  resolveDestinationId,
  calculateTariff,
  storeOrder,
  requestPickup,
  getOrderDetail,
  cancelOrder,
  trackHistoryAwb,
  printLabel,
  createAutomaticShipment,
};
