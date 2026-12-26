const jwt = require("jsonwebtoken");
const db = require("../config/db");
const { JWT_SECRET } = require("../middlewares/auth");

const getDefaultShippingOrigin = () =>
  (process.env.RAJAONGKIR_ORIGIN || process.env.SHIPPING_ORIGIN || "").trim();

const generateOtp = () => String(Math.floor(100000 + Math.random() * 900000));
const hasStoreSetup = (user) => !!(user.store_address && user.store_origin_id);

const buildAuthResponse = (u) => {
  const token = jwt.sign(
    { id: u.id, username: u.username, name: u.name, role: u.role },
    JWT_SECRET,
    { expiresIn: "7d" },
  );
  return {
    success: true,
    token,
    data: {
      id: u.id,
      username: u.username,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      balance: parseFloat(u.balance),
      store_name: u.store_name,
      store_setup_complete: hasStoreSetup(u),
    },
  };
};

const paginate = (req) => {
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 10));
  return {
    page,
    limit,
    offset: (page - 1) * limit,
    search: (req.query.search || "").trim(),
  };
};

const paginationResponse = (data, page, limit, total) => ({
  success: true,
  data,
  pagination: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
});

const slugify = (text = "") =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "produk";

const generateSku = (productId, variantId) =>
  `HSP-${String(productId).padStart(3, "0")}-${String(variantId).padStart(4, "0")}`;

const generateOrderNumber = () => {
  const d = new Date();
  const date = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rand = Math.floor(Math.random() * 9000) + 1000;
  return `HS-${date}-${rand}`;
};

const resolveVariantSku = async (customSku, variantId, productId, conn) => {
  const trimmed = (customSku || "").trim();
  if (trimmed) {
    const [existing] = await conn.query(
      "SELECT id FROM product_variants WHERE sku = ? AND id != ?",
      [trimmed, variantId || 0],
    );
    if (existing.length) throw new Error(`SKU "${trimmed}" sudah digunakan.`);
    return trimmed;
  }
  return variantId ? generateSku(productId, variantId) : null;
};

const attachPricingTiers = async (variants, conn = db) => {
  for (const variant of variants) {
    const [tiers] = await conn.query(
      "SELECT id, min_qty, max_qty, price FROM pricing_tiers WHERE variant_id = ? ORDER BY min_qty",
      [variant.id],
    );
    variant.pricing_tiers = tiers;
  }
  return variants;
};

const normalizeProductVariants = (variants, productPrice, productWeight) => {
  const basePrice = parseFloat(productPrice) || 0;
  const baseWeight =
    productWeight !== undefined && productWeight !== ""
      ? parseFloat(productWeight)
      : null;
  const list = Array.isArray(variants) ? variants : [];

  const normalized = list
    .map((variant) => ({
      ...variant,
      model: (variant.model ?? "").trim(),
      variant_name: (variant.variant_name ?? "").trim(),
      price: parseFloat(variant.price) || basePrice,
      stock: parseInt(variant.stock, 10) || 0,
      weight:
        variant.weight !== undefined && variant.weight !== ""
          ? parseFloat(variant.weight)
          : baseWeight,
    }))
    .filter(
      (variant) =>
        variant.id ||
        variant.model ||
        variant.variant_name ||
        variant.price ||
        variant.stock ||
        variant.image ||
        variant.sku ||
        (variant.cost_price !== undefined && variant.cost_price !== ""),
    );

  if (!normalized.length) {
    return [
      {
        model: "",
        variant_name: "",
        stock: 0,
        price: basePrice,
        weight: baseWeight,
      },
    ];
  }

  return normalized;
};

const parseImages = (val) => {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    return JSON.parse(val);
  } catch {
    return [];
  }
};

const getPlatformFeePercent = async (executor = db) => {
  try {
    const [rows] = await executor.query(
      "SELECT `key`, `value` FROM settings WHERE `key` IN ('marketplace_commission_rate', 'platform_fee_percent')",
    );
    const map = {};
    rows.forEach((r) => {
      map[r.key] = r.value;
    });
    const raw =
      map.marketplace_commission_rate ?? map.platform_fee_percent ?? "5";
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed) || parsed < 0) return 5;
    return Math.min(50, parsed);
  } catch {
    return 5;
  }
};

const recordBalance = async (
  conn,
  userId,
  type,
  amount,
  reference,
  note,
  { allowNegative = false } = {},
) => {
  const [users] = await conn.query(
    "SELECT balance FROM users WHERE id = ? FOR UPDATE",
    [userId],
  );
  if (!users.length) throw new Error("User tidak ditemukan.");
  const before = parseFloat(users[0].balance);
  const after = before + amount;
  if (!allowNegative && after < 0) throw new Error("Saldo tidak mencukupi.");
  await conn.query("UPDATE users SET balance = ? WHERE id = ?", [
    after,
    userId,
  ]);
  await conn.query(
    "INSERT INTO balance_transactions (user_id, type, amount, balance_before, balance_after, reference, note) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [userId, type, amount, before, after, reference, note],
  );
  return after;
};

const PHONE_PATTERNS = [
  /\b(?:\+62|62|0)\s*8[1-9]\d{7,10}\b/gi,
  /\b0\d{2,3}[\s\-]?\d{3,4}[\s\-]?\d{3,4}\b/g,
  /\b\d{3,4}[\s\-]\d{3,4}[\s\-]\d{3,4}\b/g,
  /(?:wa\.me|whatsapp|tel:|phone)/gi,
];

const sanitizeChatMessage = (text) => {
  const original = String(text || "").trim();
  if (!original)
    return { allowed: false, message: "Pesan tidak boleh kosong." };

  let filtered = original;
  let hasPhone = false;
  for (const pattern of PHONE_PATTERNS) {
    if (pattern.test(original)) hasPhone = true;
    filtered = filtered.replace(pattern, "[***]");
  }

  const digits = original.replace(/\D/g, "");
  if (
    digits.length >= 10 &&
    digits.length >= original.replace(/\s/g, "").length * 0.6
  ) {
    return {
      allowed: false,
      message:
        "Nomor telepon tidak diperbolehkan di chat. Silakan transaksi melalui website.",
    };
  }

  if (
    hasPhone &&
    filtered.replace(/\[(\*\*\*)\]/g, "").replace(/\s/g, "").length < 3
  ) {
    return {
      allowed: false,
      message:
        "Nomor telepon tidak diperbolehkan di chat. Silakan transaksi melalui website.",
    };
  }

  return {
    allowed: true,
    message: filtered,
    isFiltered: filtered !== original,
  };
};


module.exports = {
  getDefaultShippingOrigin,
  generateOtp,
  hasStoreSetup,
  buildAuthResponse,
  paginate,
  paginationResponse,
  slugify,
  generateSku,
  generateOrderNumber,
  resolveVariantSku,
  attachPricingTiers,
  normalizeProductVariants,
  parseImages,
  getPlatformFeePercent,
  recordBalance,
  sanitizeChatMessage,
};
