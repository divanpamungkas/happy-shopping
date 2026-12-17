const crypto = require("crypto");
const https = require("https");
const logger = require("../utils/logger");

const VA_PAYMENT_METHODS = [
  "VIRTUAL_ACCOUNT_BCA",
  "VIRTUAL_ACCOUNT_BANK_MANDIRI",
  "VIRTUAL_ACCOUNT_BNI",
  "VIRTUAL_ACCOUNT_BRI",
  "VIRTUAL_ACCOUNT_BANK_PERMATA",
  "VIRTUAL_ACCOUNT_BANK_CIMB",
  "VIRTUAL_ACCOUNT_BANK_DANAMON",
  "VIRTUAL_ACCOUNT_BANK_SYARIAH_MANDIRI",
  "VIRTUAL_ACCOUNT_DOKU",
  "VIRTUAL_ACCOUNT_SINARMAS",
  "VIRTUAL_ACCOUNT_MAYBANK",
  "VIRTUAL_ACCOUNT_BANK_BJB",
  "VIRTUAL_ACCOUNT_BNC",
  "VIRTUAL_ACCOUNT_BTN",
];

const QRIS_PAYMENT_METHODS = ["QRIS"];

const QRIS_SANDBOX_FALLBACK_METHODS = [
  "QRIS",
  "EMONEY_OVO",
  "EMONEY_SHOPEE_PAY",
  "EMONEY_LINKAJA",
  "EMONEY_DANA",
  "EMONEY_DOKU",
];

const ALL_PAYMENT_METHODS = [
  ...VA_PAYMENT_METHODS,
  ...QRIS_PAYMENT_METHODS,
  "EMONEY_OVO",
  "EMONEY_SHOPEE_PAY",
  "EMONEY_LINKAJA",
];

const getConfig = () => {
  const clientId = (process.env.DOKU_CLIENT_ID || "").trim();
  const secretKey = (process.env.DOKU_SECRET_KEY || "").trim();
  const merchantName = (process.env.DOKU_MERCHANT_NAME || "").trim();
  const mode = (process.env.DOKU_MODE || "production").trim().toLowerCase();
  const isSandbox = mode === "sandbox" || mode === "sanbox";
  const baseUrl = isSandbox
    ? "https://api-sandbox.doku.com"
    : "https://api.doku.com";
  const paymentDueMinutes = Math.max(
    5,
    parseInt(process.env.DOKU_PAYMENT_DUE_MINUTES || "60", 10) || 60,
  );
  const callbackUrl = (process.env.DOKU_CALLBACK_URL || "").trim();
  const returnUrl = (process.env.DOKU_RETURN_URL || "").trim();

  if (!clientId || !secretKey) {
    throw new Error(
      "Konfigurasi DOKU belum lengkap. Set DOKU_CLIENT_ID dan DOKU_SECRET_KEY di .env.",
    );
  }

  return {
    clientId,
    secretKey,
    merchantName,
    mode,
    baseUrl,
    paymentDueMinutes,
    callbackUrl,
    returnUrl,
  };
};

const getUtcTimestamp = () =>
  new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

const generateDigest = (rawBody) =>
  crypto.createHash("sha256").update(rawBody, "utf8").digest("base64");

const generateSignature = ({
  clientId,
  requestId,
  requestTimestamp,
  requestTarget,
  digest,
  secretKey,
}) => {
  const lines = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${requestTimestamp}`,
    `Request-Target:${requestTarget}`,
  ];
  if (digest) {
    lines.push(`Digest:${digest}`);
  }
  const componentString = lines.join("\n");
  const hmac = crypto
    .createHmac("sha256", secretKey)
    .update(componentString, "utf8")
    .digest("base64");
  return `HMACSHA256=${hmac}`;
};

const dokuRequest = ({ method, requestTarget, bodyObj = null }) =>
  new Promise((resolve, reject) => {
    let config;
    try {
      config = getConfig();
    } catch (err) {
      logger.error("DOKU", "Config validation failed", { error: err.message });
      return reject(err);
    }

    const requestId = crypto.randomUUID();
    const requestTimestamp = getUtcTimestamp();
    const rawBody = bodyObj ? JSON.stringify(bodyObj) : "";
    const digest = bodyObj ? generateDigest(rawBody) : null;
    const signature = generateSignature({
      clientId: config.clientId,
      requestId,
      requestTimestamp,
      requestTarget,
      digest,
      secretKey: config.secretKey,
    });

    const url = new URL(requestTarget, config.baseUrl);
    const headers = {
      "Client-Id": config.clientId,
      "Request-Id": requestId,
      "Request-Timestamp": requestTimestamp,
      Signature: signature,
    };
    if (bodyObj) {
      headers["Content-Type"] = "application/json";
      headers["Digest"] = digest;
      headers["Content-Length"] = Buffer.byteLength(rawBody, "utf8");
    }

    logger.info("DOKU", `${method} ${requestTarget}`, {
      mode: config.mode,
      requestId,
      invoice: bodyObj?.order?.invoice_number || null,
    });

    const req = https.request(
      url,
      { method, headers, timeout: 25000 },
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
            logger.error("DOKU", "Invalid JSON response from DOKU", {
              statusCode: res.statusCode,
              raw: data.slice(0, 500),
            });
            return reject(new Error("Respon DOKU tidak valid."));
          }

          if (res.statusCode < 200 || res.statusCode >= 300) {
            const rawMsg =
              parsed?.error?.message ||
              (Array.isArray(parsed?.message)
                ? parsed.message.join(", ")
                : parsed?.message) ||
              `DOKU HTTP ${res.statusCode}`;
            const errMsg = String(rawMsg).includes("PAYMENT CHANNEL IS INACTIVE")
              ? "Channel pembayaran belum aktif di DOKU Dashboard (buka Settings > Service > aktifkan QRIS / VA)."
              : String(rawMsg);
            logger.error("DOKU", `API error ${res.statusCode}`, {
              requestTarget,
              requestId,
              response: parsed,
            });
            const err = new Error(errMsg);
            err.statusCode = res.statusCode;
            err.dokuResponse = parsed;
            return reject(err);
          }

          resolve(parsed);
        });
      },
    );

    req.on("timeout", () => {
      req.destroy();
      logger.error("DOKU", "Request timeout", { requestTarget, requestId });
      reject(new Error("Koneksi ke DOKU timeout."));
    });

    req.on("error", (err) => {
      logger.error("DOKU", "Network error", {
        requestTarget,
        requestId,
        error: err.message,
      });
      reject(new Error(`Gagal menghubungi DOKU: ${err.message}`));
    });

    if (rawBody) req.write(rawBody);
    req.end();
  });

const resolvePaymentMethods = (channel = "all") => {
  const c = String(channel || "all").toLowerCase();
  if (c === "va" || c === "doku_va") return VA_PAYMENT_METHODS;
  if (c === "qris" || c === "doku_qris") return QRIS_PAYMENT_METHODS;
  return ALL_PAYMENT_METHODS;
};

const createPayment = async ({
  invoiceNumber,
  amount,
  customer = {},
  lineItems = [],
  channel = "all",
  callbackUrl,
  returnUrl,
}) => {
  const config = getConfig();
  const intAmount = Math.round(Number(amount));
  if (!invoiceNumber || !intAmount || intAmount <= 0) {
    throw new Error("Invoice number dan nominal pembayaran wajib valid.");
  }

  const resolvedReturnBase = returnUrl || config.returnUrl;
  const appendQuery = (base, params) => {
    if (!base) return "";
    const sep = base.includes("?") ? "&" : "?";
    return `${base}${sep}${new URLSearchParams(params).toString()}`;
  };

  const orderPayload = {
    amount: intAmount,
    invoice_number: String(invoiceNumber),
    currency: "IDR",
    ...(callbackUrl || config.callbackUrl
      ? { callback_url: callbackUrl || config.callbackUrl }
      : {}),
    ...(resolvedReturnBase
      ? {
          callback_url_result: appendQuery(resolvedReturnBase, {
            invoice: String(invoiceNumber),
            state: "result",
          }),
          callback_url_cancel: appendQuery(resolvedReturnBase, {
            invoice: String(invoiceNumber),
            state: "cancel",
          }),
        }
      : {}),
  };

  if (Array.isArray(lineItems) && lineItems.length > 0) {
    orderPayload.line_items = lineItems.map((item) => ({
      name: String(item.name || "Produk").slice(0, 100),
      price: Math.round(Number(item.price) || 0),
      quantity: Math.max(1, parseInt(item.quantity, 10) || 1),
    }));
  }

  const payload = {
    order: orderPayload,
    payment: {
      payment_due_date: config.paymentDueMinutes,
      payment_method_types: resolvePaymentMethods(channel),
    },
    customer: {
      id: String(customer.id || invoiceNumber).slice(0, 64),
      name: String(customer.name || "Customer").slice(0, 100),
      email: String(customer.email || "customer@happyshopping.id"),
      phone: String(customer.phone || "081234567890").replace(/\D/g, ""),
      ...(customer.address
        ? { address: String(customer.address).slice(0, 200) }
        : {}),
      country: "ID",
    },
    ...(config.merchantName
      ? { additional_info: { merchant_name: config.merchantName } }
      : {}),
  };

  let result;
  let fallbackUsed = false;
  try {
    result = await dokuRequest({
      method: "POST",
      requestTarget: "/checkout/v1/payment",
      bodyObj: payload,
    });
  } catch (err) {
    const isInactive = String(err.dokuResponse?.message || err.message).includes(
      "PAYMENT CHANNEL IS INACTIVE",
    );
    const isQris = ["qris", "doku_qris"].includes(String(channel || "").toLowerCase());
    const isSandbox = config.mode === "sandbox" || config.mode === "sanbox";
    if (isInactive && isQris && isSandbox) {
      logger.warn(
        "DOKU",
        "QRIS inactive in sandbox, falling back to e-wallet channels",
        { invoiceNumber },
      );
      fallbackUsed = true;
      payload.payment.payment_method_types = QRIS_SANDBOX_FALLBACK_METHODS;
      result = await dokuRequest({
        method: "POST",
        requestTarget: "/checkout/v1/payment",
        bodyObj: payload,
      });
    } else {
      throw err;
    }
  }

  const paymentData = result?.response?.payment || {};
  const orderData = result?.response?.order || {};

  logger.info("DOKU", "Payment created", {
    invoiceNumber: orderData.invoice_number || invoiceNumber,
    tokenId: paymentData.token_id || null,
    expiredDate: paymentData.expired_datetime || paymentData.expired_date || null,
    fallbackUsed,
  });

  return {
    invoice_number: orderData.invoice_number || invoiceNumber,
    amount: intAmount,
    token_id: paymentData.token_id || null,
    payment_url: paymentData.url || null,
    expired_date:
      paymentData.expired_datetime || paymentData.expired_date || null,
    fallback_ewallet: fallbackUsed,
    raw: result,
  };
};

const checkPaymentStatus = async (invoiceNumber) => {
  if (!invoiceNumber) {
    throw new Error("Invoice number wajib diisi.");
  }
  const encodedInvoice = encodeURIComponent(String(invoiceNumber));
  const requestTarget = `/orders/v1/status/${encodedInvoice}`;

  const result = await dokuRequest({
    method: "GET",
    requestTarget,
  });

  const rawStatus =
    result?.transaction?.status ||
    result?.response?.transaction?.status ||
    "PENDING";
  const channelName =
    result?.transaction?.payment_channel_name ||
    result?.channel?.id ||
    result?.transaction?.channel ||
    null;

  logger.info("DOKU", "Payment status checked", {
    invoiceNumber,
    rawStatus,
    channelName,
  });

  return {
    invoice_number:
      result?.order?.invoice_number || String(invoiceNumber),
    raw_status: String(rawStatus).toUpperCase(),
    normalized_status: normalizeDokuStatus(rawStatus),
    channel: channelName,
    amount: Number(result?.order?.amount || 0),
    transaction_date: result?.transaction?.date || null,
    raw: result,
  };
};

const verifyNotificationSignature = (headers, rawBody, requestTarget) => {
  const config = getConfig();
  const clientId = headers["client-id"] || headers["Client-Id"] || "";
  const requestId = headers["request-id"] || headers["Request-Id"] || "";
  const requestTimestamp =
    headers["request-timestamp"] || headers["Request-Timestamp"] || "";
  const incomingSignature = headers["signature"] || headers["Signature"] || "";
  const incomingDigest = headers["digest"] || headers["Digest"] || "";

  if (!clientId || !requestId || !requestTimestamp || !incomingSignature) {
    logger.warn("DOKU", "Notification missing required headers", {
      hasClientId: !!clientId,
      hasRequestId: !!requestId,
      hasTimestamp: !!requestTimestamp,
      hasSignature: !!incomingSignature,
    });
    return { valid: false, reason: "Header notifikasi DOKU tidak lengkap." };
  }

  if (clientId !== config.clientId) {
    logger.warn("DOKU", "Notification Client-Id mismatch", {
      receivedClientId: clientId,
    });
    return { valid: false, reason: "Client-Id tidak cocok." };
  }

  const bodyString = typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody || {});
  const computedDigest = generateDigest(bodyString);
  const normalizedIncomingDigest = String(incomingDigest || "").replace(
    /^SHA-256=/i,
    "",
  );

  if (normalizedIncomingDigest && normalizedIncomingDigest !== computedDigest) {
    logger.warn("DOKU", "Notification Digest mismatch", { requestId });
    return { valid: false, reason: "Digest tidak valid." };
  }

  const headerTarget = headers["request-target"] || headers["Request-Target"] || "";
  const targetPath = (
    headerTarget ||
    requestTarget ||
    "/api/payments/doku/notification"
  ).split("?")[0];
  const expectedSignature = generateSignature({
    clientId,
    requestId,
    requestTimestamp,
    requestTarget: targetPath,
    digest: computedDigest,
    secretKey: config.secretKey,
  });

  const sigA = Buffer.from(expectedSignature, "utf8");
  const sigB = Buffer.from(incomingSignature, "utf8");
  const match =
    sigA.length === sigB.length && crypto.timingSafeEqual(sigA, sigB);

  if (!match) {
    logger.warn("DOKU", "Notification Signature mismatch", {
      requestId,
      targetPath,
    });
    return { valid: false, reason: "Signature tidak valid." };
  }

  return { valid: true };
};

const normalizeDokuStatus = (rawStatus) => {
  const s = String(rawStatus || "").toUpperCase();
  if (["SUCCESS", "SETTLED", "PAID", "COMPLETED"].includes(s)) return "paid";
  if (["EXPIRED", "TIMEOUT"].includes(s)) return "expired";
  if (["FAILED", "VOID", "CANCELLED", "DECLINED", "REJECTED"].includes(s)) {
    return "failed";
  }
  return "pending";
};

module.exports = {
  VA_PAYMENT_METHODS,
  QRIS_PAYMENT_METHODS,
  ALL_PAYMENT_METHODS,
  createPayment,
  checkPaymentStatus,
  verifyNotificationSignature,
  normalizeDokuStatus,
  generateDigest,
  generateSignature,
};
