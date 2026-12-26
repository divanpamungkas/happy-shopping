const express = require("express");
const db = require("../config/db");
const { upload } = require("../config/upload");
const cache = require("../middlewares/cache");
const {
  authenticateToken,
  authorizeRoles,
  MEMBER_ROLES,
  isStoreOwner,
} = require("../middlewares/auth");
const {
  paginate,
  paginationResponse,
  slugify,
  generateSku,
  resolveVariantSku,
  attachPricingTiers,
  normalizeProductVariants,
  parseImages,
} = require("../utils/helpers");

const router = express.Router();

router.get("/api/banners", async (req, res) => {
  try {
    const activeOnly = req.query.all !== "1";
    const cacheKey = `banners:${activeOnly ? "active" : "all"}`;
    const cached = cache.get(cacheKey);
    if (cached) return res.json({ success: true, data: cached });
    const [rows] = await db.query(
      `SELECT * FROM banners ${activeOnly ? "WHERE is_active = 1" : ""} ORDER BY sort_order ASC, id DESC`,
    );
    cache.set(cacheKey, rows, 120);
    res.json({ success: true, data: rows });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil banner." });
  }
});

router.post(
  "/api/banners",
  authenticateToken,
  authorizeRoles("admin"),
  upload.single("image"),
  async (req, res) => {
    try {
      const { title, subtitle, link_url, sort_order, is_active } = req.body;
      const image = req.file
        ? `/uploads-happy-shopping/${req.file.filename}`
        : req.body.image;
      if (!title || !image)
        return res
          .status(400)
          .json({ success: false, message: "Title dan gambar wajib." });
      const [r] = await db.query(
        "INSERT INTO banners (title, subtitle, image, link_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?)",
        [
          title,
          subtitle || null,
          image,
          link_url || null,
          parseInt(sort_order) || 0,
          is_active === "0" ? 0 : 1,
        ],
      );
      res.status(201).json({ success: true, data: { id: r.insertId } });
    } catch (e) {
      res
        .status(500)
        .json({ success: false, message: "Gagal membuat banner." });
    }
  },
);

router.put(
  "/api/banners/:id",
  authenticateToken,
  authorizeRoles("admin"),
  upload.single("image"),
  async (req, res) => {
    try {
      const { title, subtitle, link_url, sort_order, is_active } = req.body;
      const image = req.file
        ? `/uploads-happy-shopping/${req.file.filename}`
        : req.body.image;
      await db.query(
        "UPDATE banners SET title=?, subtitle=?, image=COALESCE(?, image), link_url=?, sort_order=?, is_active=? WHERE id=?",
        [
          title,
          subtitle,
          image,
          link_url,
          parseInt(sort_order) || 0,
          is_active === "0" ? 0 : 1,
          req.params.id,
        ],
      );
      cache.invalidatePrefix("banners:"); res.json({ success: true, message: "Banner diperbarui." });
    } catch (e) {
      res
        .status(500)
        .json({ success: false, message: "Gagal memperbarui banner." });
    }
  },
);

router.delete(
  "/api/banners/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    await db.query("DELETE FROM banners WHERE id = ?", [req.params.id]);
    cache.invalidatePrefix("banners:"); res.json({ success: true, message: "Banner dihapus." });
  },
);

// ============ CATEGORIES ============

router.get("/api/categories", async (req, res) => {
  const [rows] = await db.query(
    "SELECT * FROM categories WHERE is_active = 1 ORDER BY name",
  );
  res.json({ success: true, data: rows });
});

router.get(
  "/api/admin/categories",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    let q = "SELECT * FROM categories WHERE 1=1";
    let cq = "SELECT COUNT(*) as total FROM categories WHERE 1=1";
    const p = [];
    if (search) {
      q += " AND name LIKE ?";
      cq += " AND name LIKE ?";
      p.push(`%${search}%`);
    }
    q += " ORDER BY name LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

router.post(
  "/api/admin/categories",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { name, icon } = req.body;
    const slug = slugify(name);
    await db.query(
      "INSERT INTO categories (name, slug, icon) VALUES (?, ?, ?)",
      [name, slug, icon],
    );
    cache.invalidatePrefix("categories:"); res.status(201).json({ success: true, message: "Kategori ditambahkan." });
  },
);

router.put(
  "/api/admin/categories/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    const { name, icon, is_active } = req.body;
    await db.query(
      "UPDATE categories SET name=?, slug=?, icon=?, is_active=? WHERE id=?",
      [name, slugify(name), icon, is_active ? 1 : 0, req.params.id],
    );
    cache.invalidatePrefix("categories:"); res.json({ success: true, message: "Kategori diperbarui." });
  },
);

router.delete(
  "/api/admin/categories/:id",
  authenticateToken,
  authorizeRoles("admin"),
  async (req, res) => {
    await db.query("DELETE FROM categories WHERE id = ?", [req.params.id]);
    cache.invalidatePrefix("categories:"); res.json({ success: true, message: "Kategori dihapus." });
  },
);

// ============ PRODUCTS (PUBLIC) ============

router.get("/api/products", async (req, res) => {
  try {
    const { page, limit, offset, search } = paginate(req);
    const { category_id, seller_id, sort = "newest" } = req.query;
    let q = `SELECT p.*, u.store_name as seller_name, c.name as category_name
      FROM products p JOIN users u ON p.seller_id = u.id LEFT JOIN categories c ON p.category_id = c.id
      WHERE p.status = 'active' AND u.is_active = 1`;
    let cq = `SELECT COUNT(*) as total FROM products p JOIN users u ON p.seller_id = u.id WHERE p.status = 'active' AND u.is_active = 1`;
    const p = [];
    if (search) {
      q += " AND (p.name LIKE ? OR u.store_name LIKE ?)";
      cq += " AND (p.name LIKE ? OR u.store_name LIKE ?)";
      p.push(`%${search}%`, `%${search}%`);
    }
    if (category_id) {
      q += " AND p.category_id = ?";
      cq += " AND p.category_id = ?";
      p.push(category_id);
    }
    if (seller_id) {
      q += " AND p.seller_id = ?";
      cq += " AND p.seller_id = ?";
      p.push(seller_id);
    }
    const sortMap = {
      newest: "p.created_at DESC",
      price_asc: "p.price ASC",
      price_desc: "p.price DESC",
      popular: "p.sold_count DESC",
    };
    q += ` ORDER BY ${sortMap[sort] || sortMap.newest} LIMIT ? OFFSET ?`;
    const [rows] = await db.query(q, [...p, limit, offset]);
    rows.forEach((r) => {
      r.images = parseImages(r.images);
    });
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil produk." });
  }
});

router.get("/api/products/:id", async (req, res) => {
  try {
    const [products] = await db.query(
      `SELECT p.*, u.store_name as seller_name, u.id as seller_user_id, c.name as category_name
       FROM products p JOIN users u ON p.seller_id = u.id LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?`,
      [req.params.id],
    );
    if (!products.length)
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan." });
    const product = products[0];
    product.images = parseImages(product.images);
    const [variants] = await db.query(
      "SELECT * FROM product_variants WHERE product_id = ?",
      [product.id],
    );
    await attachPricingTiers(variants);
    product.variants = variants;
    product.models = [...new Set(variants.map((v) => v.model))];
    res.json({ success: true, data: product });
  } catch (e) {
    res
      .status(500)
      .json({ success: false, message: "Gagal mengambil detail produk." });
  }
});

// ============ SELLER / ADMIN PRODUCTS ============

const saveProduct = async (req, res, isUpdate = false) => {
  const updating = isUpdate === true;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const {
      name,
      description,
      price,
      weight,
      category_id,
      status,
      variants,
      images,
    } = req.body;
    const rawVariants =
      typeof variants === "string" ? JSON.parse(variants) : variants;
    const parsedImages =
      typeof images === "string" ? JSON.parse(images) : images || [];
    const parsedVariants = normalizeProductVariants(rawVariants, price, weight);

    if (!name?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Nama produk wajib." });
    }
    if (
      !parseFloat(price) &&
      !parsedVariants.some((variant) => parseFloat(variant.price) > 0)
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Harga produk wajib." });
    }

    if (!updating && req.user.role !== "admin") {
      const [seller] = await conn.query(
        "SELECT store_address, store_origin_id FROM users WHERE id = ?",
        [req.user.id],
      );
      if (
        !seller.length ||
        !seller[0].store_address ||
        !seller[0].store_origin_id
      ) {
        return res.status(400).json({
          success: false,
          message: "Lengkapi alamat toko di Pengaturan Toko terlebih dahulu.",
          code: "STORE_SETUP_REQUIRED",
        });
      }
    }

    const sellerId =
      req.user.role === "admin" && req.body.seller_id
        ? req.body.seller_id
        : req.user.id;
    const slug = slugify(name);
    let productId = req.params.id;

    if (updating) {
      const [existing] = await conn.query(
        "SELECT seller_id FROM products WHERE id = ?",
        [productId],
      );
      if (!existing.length)
        return res
          .status(404)
          .json({ success: false, message: "Produk tidak ditemukan." });
      if (req.user.role !== "admin" && existing[0].seller_id !== req.user.id) {
        return res
          .status(403)
          .json({ success: false, message: "Bukan produk Anda." });
      }
      await conn.query(
        "UPDATE products SET name=?, slug=?, description=?, price=?, weight=?, category_id=?, status=?, images=? WHERE id=?",
        [
          name,
          slug,
          description,
          parseFloat(price) || 0,
          parseFloat(weight) || 100,
          category_id || null,
          status || "active",
          JSON.stringify(parsedImages),
          productId,
        ],
      );
    } else {
      const [r] = await conn.query(
        "INSERT INTO products (seller_id, category_id, name, slug, description, price, weight, images, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        [
          sellerId,
          category_id || null,
          name,
          slug,
          description,
          parseFloat(price) || 0,
          parseFloat(weight) || 100,
          JSON.stringify(parsedImages),
          status || "active",
        ],
      );
      productId = r.insertId;
    }

    const [existingVariants] = await conn.query(
      "SELECT id FROM product_variants WHERE product_id = ?",
      [productId],
    );
    const inputIds = parsedVariants.map((v) => v.id).filter(Boolean);
    const toDelete = existingVariants
      .map((v) => v.id)
      .filter((id) => !inputIds.includes(id));
    if (toDelete.length)
      await conn.query("DELETE FROM product_variants WHERE id IN (?)", [
        toDelete,
      ]);

    for (const variant of parsedVariants) {
      const vPrice = parseFloat(variant.price) || parseFloat(price) || 0;
      const costPrice =
        variant.cost_price !== undefined && variant.cost_price !== ""
          ? parseFloat(variant.cost_price)
          : null;
      const stock = parseInt(variant.stock) || 0;

      if (variant.id) {
        const sku = await resolveVariantSku(
          variant.sku,
          variant.id,
          productId,
          conn,
        );
        await conn.query(
          "UPDATE product_variants SET sku=?, model=?, variant_name=?, stock=?, price=?, cost_price=?, image=?, weight=? WHERE id=?",
          [
            sku,
            variant.model || "",
            variant.variant_name || "",
            stock,
            vPrice,
            costPrice,
            variant.image || null,
            variant.weight || null,
            variant.id,
          ],
        );
        await conn.query("DELETE FROM pricing_tiers WHERE variant_id = ?", [
          variant.id,
        ]);
        if (variant.pricing_tiers?.length) {
          for (const tier of variant.pricing_tiers) {
            await conn.query(
              "INSERT INTO pricing_tiers (variant_id, min_qty, max_qty, price) VALUES (?, ?, ?, ?)",
              [
                variant.id,
                tier.min_qty || 1,
                tier.max_qty || 999999,
                tier.price,
              ],
            );
          }
        }
      } else {
        const [vr] = await conn.query(
          "INSERT INTO product_variants (product_id, model, variant_name, stock, price, cost_price, image, weight) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          [
            productId,
            variant.model || "",
            variant.variant_name || "",
            stock,
            vPrice,
            costPrice,
            variant.image || null,
            variant.weight || null,
          ],
        );
        const variantId = vr.insertId;
        const sku = await resolveVariantSku(
          variant.sku,
          variantId,
          productId,
          conn,
        );
        await conn.query("UPDATE product_variants SET sku = ? WHERE id = ?", [
          sku || generateSku(productId, variantId),
          variantId,
        ]);
        if (stock > 0) {
          await conn.query(
            'INSERT INTO stock_logs (variant_id, type, quantity, reference, log_date) VALUES (?, "in", ?, "Initial Stock", NOW())',
            [variantId, stock],
          );
        }
      }
    }

    await conn.commit();
    res.json({
      success: true,
      message: updating ? "Produk diperbarui." : "Produk ditambahkan.",
      data: { id: productId },
    });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({
      success: false,
      message: e.message || "Gagal menyimpan produk.",
    });
  } finally {
    conn.release();
  }
};

router.get(
  "/api/seller/products",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const { page, limit, offset, search } = paginate(req);
    const sellerId =
      req.user.role === "admin" && req.query.seller_id
        ? req.query.seller_id
        : req.user.id;
    let q =
      "SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.seller_id = ?";
    let cq = "SELECT COUNT(*) as total FROM products WHERE seller_id = ?";
    const p = [sellerId];
    if (search) {
      q += " AND p.name LIKE ?";
      cq += " AND name LIKE ?";
      p.push(`%${search}%`);
    }
    q += " ORDER BY p.created_at DESC LIMIT ? OFFSET ?";
    const [rows] = await db.query(q, [...p, limit, offset]);
    rows.forEach((r) => {
      r.images = parseImages(r.images);
    });
    const [[{ total }]] = await db.query(cq, p);
    res.json(paginationResponse(rows, page, limit, total));
  },
);

router.get(
  "/api/seller/products/:id",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const [products] = await db.query("SELECT * FROM products WHERE id = ?", [
      req.params.id,
    ]);
    if (!products.length)
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan." });
    if (req.user.role !== "admin" && products[0].seller_id !== req.user.id) {
      return res
        .status(403)
        .json({ success: false, message: "Bukan produk Anda." });
    }
    const product = products[0];
    product.images = parseImages(product.images);
    const [variants] = await db.query(
      "SELECT * FROM product_variants WHERE product_id = ?",
      [product.id],
    );
    await attachPricingTiers(variants);
    product.variants = variants;
    res.json({ success: true, data: product });
  },
);

router.post(
  "/api/seller/products",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  (req, res) => saveProduct(req, res, false),
);
router.put(
  "/api/seller/products/:id",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  (req, res) => saveProduct(req, res, true),
);

router.delete(
  "/api/seller/products/:id",
  authenticateToken,
  authorizeRoles(...MEMBER_ROLES, "admin"),
  async (req, res) => {
    const [p] = await db.query("SELECT seller_id FROM products WHERE id = ?", [
      req.params.id,
    ]);
    if (!p.length)
      return res
        .status(404)
        .json({ success: false, message: "Produk tidak ditemukan." });
    if (req.user.role !== "admin" && p[0].seller_id !== req.user.id)
      return res
        .status(403)
        .json({ success: false, message: "Bukan produk Anda." });
    await db.query("DELETE FROM products WHERE id = ?", [req.params.id]);
    res.json({ success: true, message: "Produk dihapus." });
  },
);


module.exports = router;
