const https = require("https");
const logger = require("../utils/logger");

const SUPPORTED_COURIERS = ["jne", "sicepat", "ide", "sap"];

const getConfig = () => {
  const apiKey = (
    process.env.RAJAONGKIR_API_KEY ||
    process.env.RAJAONGKIR_KEY ||
    ""
  ).trim();
  const origin = (
    process.env.RAJAONGKIR_ORIGIN ||
    process.env.SHIPPING_ORIGIN ||
    ""
  ).trim();
  const originType = (
    process.env.RAJAONGKIR_ORIGIN_TYPE || "district"
  ).trim().toLowerCase();
  const baseUrl = (
    process.env.RAJAONGKIR_BASE_URL || "https://rajaongkir.komerce.id/api/v1"
  )
    .trim()
    .replace(/\/+$/, "");

  if (!apiKey) {
    throw new Error("RAJAONGKIR_API_KEY belum diset di .env.");
  }

  const isLegacyPro = baseUrl.includes("pro.rajaongkir.com");
  return { apiKey, origin, originType, baseUrl, isLegacyPro };
};

const httpRequest = ({ method, urlString, headers = {}, formBody = null }) =>
  new Promise((resolve, reject) => {
    const postData = formBody ? new URLSearchParams(formBody).toString() : null;
    const reqHeaders = { ...headers };
    if (postData !== null) {
      reqHeaders["Content-Type"] = "application/x-www-form-urlencoded";
      reqHeaders["Content-Length"] = Buffer.byteLength(postData, "utf8");
    }

    const req = https.request(
      urlString,
      { method, headers: reqHeaders, timeout: 20000, family: 4 },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          let parsed;
          try {
            parsed = data ? JSON.parse(data) : {};
          } catch {
            logger.error("RAJAONGKIR", "Invalid JSON response", {
              url: urlString,
              statusCode: res.statusCode,
              raw: data.slice(0, 300),
            });
            return reject(new Error("Respon RajaOngkir tidak valid."));
          }

          if (res.statusCode < 200 || res.statusCode >= 300) {
            const msg =
              parsed?.meta?.message ||
              parsed?.rajaongkir?.status?.description ||
              `RajaOngkir HTTP ${res.statusCode}`;
            logger.error("RAJAONGKIR", `API error ${res.statusCode}`, {
              url: urlString,
              message: msg,
            });
            const err = new Error(msg);
            err.statusCode = res.statusCode;
            return reject(err);
          }

          resolve(parsed);
        });
      },
    );

    req.on("timeout", () => {
      req.destroy();
      logger.error("RAJAONGKIR", "Request timeout", { url: urlString });
      reject(new Error("Koneksi ke RajaOngkir timeout."));
    });

    req.on("error", (err) => {
      const errMsg = err.message || err.code || String(err);
      logger.error("RAJAONGKIR", "Network error", {
        url: urlString,
        error: errMsg,
      });
      reject(new Error(`Gagal menghubungi RajaOngkir: ${errMsg}`));
    });

    if (postData !== null) req.write(postData);
    req.end();
  });

const getProvinces = async () => {
  const { apiKey, baseUrl, isLegacyPro } = getConfig();
  const urlString = isLegacyPro
    ? `${baseUrl}/province`
    : `${baseUrl}/destination/province`;

  logger.info("RAJAONGKIR", "GET provinces", { isLegacyPro });
  const res = await httpRequest({
    method: "GET",
    urlString,
    headers: { key: apiKey },
  });

  if (isLegacyPro) {
    const rows = res?.rajaongkir?.results || [];
    return rows.map((p) => ({
      id: String(p.province_id),
      name: p.province,
    }));
  }

  return (res?.data || []).map((p) => ({
    id: String(p.id),
    name: p.name,
  }));
};

const getCities = async (provinceId) => {
  const { apiKey, baseUrl, isLegacyPro } = getConfig();
  const prov = provinceId ? String(provinceId).trim() : "";

  const urlString = isLegacyPro
    ? `${baseUrl}/city${prov ? `?province=${encodeURIComponent(prov)}` : ""}`
    : `${baseUrl}/destination/city/${encodeURIComponent(prov)}`;

  if (!isLegacyPro && !prov) {
    throw new Error("province_id wajib diisi.");
  }

  logger.info("RAJAONGKIR", "GET cities", { provinceId: prov, isLegacyPro });
  const res = await httpRequest({
    method: "GET",
    urlString,
    headers: { key: apiKey },
  });

  if (isLegacyPro) {
    const rows = res?.rajaongkir?.results || [];
    return rows.map((c) => ({
      id: String(c.city_id),
      province_id: String(c.province_id),
      name: `${c.type ? `${c.type} ` : ""}${c.city_name}`.trim(),
      type: c.type || "",
      postal_code: c.postal_code || "",
    }));
  }

  return (res?.data || []).map((c) => ({
    id: String(c.id),
    province_id: prov,
    name: c.name,
    type: c.type || "",
    postal_code: c.zip_code || c.postal_code || "",
  }));
};

const getDistricts = async (cityId) => {
  const { apiKey, baseUrl, isLegacyPro } = getConfig();
  const city = String(cityId || "").trim();
  if (!city) throw new Error("city_id wajib diisi.");

  const urlString = isLegacyPro
    ? `${baseUrl}/subdistrict?city=${encodeURIComponent(city)}`
    : `${baseUrl}/destination/district/${encodeURIComponent(city)}`;

  logger.info("RAJAONGKIR", "GET districts", { cityId: city, isLegacyPro });
  const res = await httpRequest({
    method: "GET",
    urlString,
    headers: { key: apiKey },
  });

  if (isLegacyPro) {
    const rows = res?.rajaongkir?.results || [];
    return rows.map((d) => ({
      id: String(d.subdistrict_id),
      city_id: String(d.city_id),
      name: d.subdistrict_name,
    }));
  }

  return (res?.data || []).map((d) => ({
    id: String(d.id),
    city_id: city,
    name: d.name,
  }));
};

const searchDestinations = async (search) => {
  const { apiKey, baseUrl, isLegacyPro } = getConfig();
  const q = String(search || "").trim();
  if (!q) return [];

  if (isLegacyPro) {
    const cities = await getCities("");
    const lower = q.toLowerCase();
    return cities
      .filter((c) => c.name.toLowerCase().includes(lower))
      .slice(0, 15)
      .map((c) => ({ id: c.id, label: c.name, type: "city" }));
  }

  const urlString = `${baseUrl}/destination/domestic-destination?search=${encodeURIComponent(q)}&limit=10&offset=0`;
  logger.info("RAJAONGKIR", "GET domestic-destination", { search: q });
  const res = await httpRequest({
    method: "GET",
    urlString,
    headers: { key: apiKey },
  });
  return res?.data || [];
};

const normalizeCouriers = (couriers) => {
  const raw = Array.isArray(couriers)
    ? couriers
    : String(couriers || SUPPORTED_COURIERS.join(":"))
        .split(/[:,]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
  const filtered = raw.filter((c) => SUPPORTED_COURIERS.includes(c));
  return filtered.length ? filtered : SUPPORTED_COURIERS;
};

const calculateCost = async ({
  origin,
  destination,
  weight,
  couriers = SUPPORTED_COURIERS,
  originType,
  destinationType = "district",
}) => {
  const config = getConfig();
  const finalOrigin = String(origin || config.origin || "").trim();
  const finalDest = String(destination || "").trim();
  const finalWeight = Math.max(1, Math.ceil(parseFloat(weight) || 100));
  const courierList = normalizeCouriers(couriers);

  if (!finalOrigin) {
    throw new Error(
      "Origin pengiriman belum dikonfigurasi. Set RAJAONGKIR_ORIGIN di .env atau alamat pickup toko.",
    );
  }
  if (!finalDest) {
    throw new Error("Destinasi pengiriman wajib diisi.");
  }

  logger.info("RAJAONGKIR", "Calculate shipping cost", {
    origin: finalOrigin,
    destination: finalDest,
    weight: finalWeight,
    couriers: courierList,
    destinationType,
    isLegacyPro: config.isLegacyPro,
  });

  if (config.isLegacyPro) {
    const oType = originType || (config.originType === "city" ? "city" : "subdistrict");
    const dType = destinationType === "city" ? "city" : "subdistrict";
    const res = await httpRequest({
      method: "POST",
      urlString: `${config.baseUrl}/cost`,
      headers: { key: config.apiKey },
      formBody: {
        origin: finalOrigin,
        originType: oType,
        destination: finalDest,
        destinationType: dType,
        weight: String(finalWeight),
        courier: courierList.join(":"),
      },
    });

    const results = res?.rajaongkir?.results || [];
    const services = [];
    for (const courier of results) {
      const code = String(courier.code || "").toLowerCase();
      const name = courier.name || code.toUpperCase();
      for (const item of courier.costs || []) {
        const firstCost = (item.cost || [])[0];
        if (!firstCost) continue;
        services.push({
          code,
          name,
          service: item.service,
          description: item.description || item.service,
          cost: Number(firstCost.value) || 0,
          etd: firstCost.etd ? `${firstCost.etd} hari` : "-",
        });
      }
    }
    return services.sort((a, b) => a.cost - b.cost);
  }

  const formBody = {
    origin: finalOrigin,
    destination: finalDest,
    weight: String(finalWeight),
    courier: courierList.join(":"),
  };

  const primaryPath =
    destinationType === "district"
      ? "/calculate/district/domestic-cost"
      : "/calculate/domestic-cost";

  let res;
  try {
    res = await httpRequest({
      method: "POST",
      urlString: `${config.baseUrl}${primaryPath}`,
      headers: { key: config.apiKey },
      formBody,
    });
  } catch (err) {
    if (primaryPath === "/calculate/district/domestic-cost") {
      logger.warn("RAJAONGKIR", "District cost failed, retrying domestic-cost", {
        error: err.message,
      });
      res = await httpRequest({
        method: "POST",
        urlString: `${config.baseUrl}/calculate/domestic-cost`,
        headers: { key: config.apiKey },
        formBody,
      });
    } else {
      throw err;
    }
  }

  const rows = Array.isArray(res?.data) ? res.data : [];
  return rows
    .filter((item) =>
      courierList.includes(String(item.code || "").toLowerCase()),
    )
    .map((item) => ({
      code: String(item.code || "").toLowerCase(),
      name: item.name || String(item.code || "").toUpperCase(),
      service: item.service || "REG",
      description: item.description || item.service || "",
      cost: Number(item.cost) || 0,
      etd: item.etd || "-",
    }))
    .sort((a, b) => a.cost - b.cost);
};

const trackWaybill = async ({ awb, courier, lastPhoneNumber = "" }) => {
  const config = getConfig();
  const cleanAwb = String(awb || "").trim();
  const cleanCourier = String(courier || "").trim().toLowerCase();
  const cleanLastPhone = String(lastPhoneNumber || "")
    .replace(/\D/g, "")
    .slice(-5);

  if (!cleanAwb) {
    throw new Error("Nomor resi (AWB) wajib diisi.");
  }
  if (!cleanCourier) {
    throw new Error("Kode kurir wajib diisi (misal: jne, jnt, sicepat).");
  }

  logger.info("RAJAONGKIR", "Track waybill", {
    awb: cleanAwb,
    courier: cleanCourier,
    isLegacyPro: config.isLegacyPro,
  });

  if (config.isLegacyPro) {
    const res = await httpRequest({
      method: "POST",
      urlString: `${config.baseUrl}/waybill`,
      headers: { key: config.apiKey },
      formBody: {
        waybill: cleanAwb,
        courier: cleanCourier,
      },
    });
    const r = res?.rajaongkir?.result || {};
    const manifest = (r.manifest || []).map((m) => ({
      code: m.manifest_code || "",
      description: m.manifest_description || "",
      date: m.manifest_date || "",
      time: m.manifest_time || "",
      location: m.city_name || "",
    }));
    const status = r.delivery_status?.status || r.summary?.status || "ON PROCESS";
    return {
      delivered: Boolean(r.delivered) || String(status).toUpperCase() === "DELIVERED",
      status: String(status).toUpperCase(),
      summary: r.summary || {},
      delivery_status: r.delivery_status || {},
      manifest,
      raw: res,
    };
  }

  const params = new URLSearchParams({
    awb: cleanAwb,
    courier: cleanCourier,
  });
  if (cleanLastPhone && cleanCourier === "jne") {
    params.set("last_phone_number", cleanLastPhone);
  }

  const res = await httpRequest({
    method: "POST",
    urlString: `${config.baseUrl}/track/waybill?${params.toString()}`,
    headers: { key: config.apiKey },
  });

  const d = res?.data || {};
  const manifest = (d.manifest || []).map((m) => ({
    code: m.manifest_code || m.code || "",
    description: m.manifest_description || m.description || "",
    date: m.manifest_date || m.date || "",
    time: m.manifest_time || m.time || "",
    location: m.city_name || m.location || "",
  }));
  const status =
    d.delivery_status?.status ||
    d.summary?.status ||
    (d.delivered ? "DELIVERED" : "ON PROCESS");

  return {
    delivered: Boolean(d.delivered) || String(status).toUpperCase() === "DELIVERED",
    status: String(status).toUpperCase(),
    summary: d.summary || {},
    details: d.details || {},
    delivery_status: d.delivery_status || {},
    manifest,
    raw: res,
  };
};

module.exports = {
  SUPPORTED_COURIERS,
  getProvinces,
  getCities,
  getDistricts,
  searchDestinations,
  calculateCost,
  trackWaybill,
};
