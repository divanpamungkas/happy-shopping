const db = require("./db");
const logger = require("../utils/logger");

const ensureOtpTable = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS otp_codes (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      code VARCHAR(6) NOT NULL,
      expires_at DATETIME NOT NULL,
      used TINYINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
};

const ensurePasswordResetsTable = async () => {
  await db.query(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      code VARCHAR(6) NOT NULL,
      expires_at DATETIME NOT NULL,
      used TINYINT NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
};

const ensureEmailVerifiedColumn = async () => {
  try {
    await db.query(
      "ALTER TABLE users ADD COLUMN email_verified TINYINT NOT NULL DEFAULT 1",
    );
  } catch (e) {
    if (e.code !== "ER_DUP_FIELDNAME") throw e;
  }
};

const ensureDokuAndShippingSchema = async () => {
  await db.query(`
    ALTER TABLE orders
    MODIFY payment_type ENUM('balance', 'cod', 'transfer', 'doku', 'doku_va', 'doku_qris') NOT NULL DEFAULT 'balance'
  `);

  await db.query(`
    ALTER TABLE orders
    MODIFY status ENUM('pending', 'processing', 'shipped', 'delivered', 'completed', 'cancelled', 'returned') NOT NULL DEFAULT 'pending'
  `);

  const orderColumns = [
    "ALTER TABLE orders ADD COLUMN payment_status ENUM('unpaid', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'unpaid' AFTER payment_type",
    "ALTER TABLE orders ADD COLUMN stock_deducted TINYINT(1) NOT NULL DEFAULT 0 AFTER payment_status",
    "ALTER TABLE orders ADD COLUMN idempotency_key VARCHAR(100) DEFAULT NULL AFTER order_number",
    "ALTER TABLE orders ADD COLUMN payment_reference VARCHAR(100) DEFAULT NULL AFTER stock_deducted",
    "ALTER TABLE orders ADD COLUMN payment_channel VARCHAR(100) DEFAULT NULL AFTER payment_reference",
    "ALTER TABLE orders ADD COLUMN payment_url TEXT DEFAULT NULL AFTER payment_channel",
    "ALTER TABLE orders ADD COLUMN paid_at DATETIME DEFAULT NULL AFTER payment_url",
    "ALTER TABLE orders ADD COLUMN destination_label VARCHAR(255) DEFAULT NULL AFTER destination_id",
    "ALTER TABLE orders ADD COLUMN tracking_number VARCHAR(100) DEFAULT NULL AFTER shipping_etd",
    "ALTER TABLE orders ADD COLUMN komerce_order_no VARCHAR(100) DEFAULT NULL AFTER tracking_number",
    "ALTER TABLE orders ADD COLUMN shipping_label_url TEXT DEFAULT NULL AFTER komerce_order_no",
    "ALTER TABLE orders ADD COLUMN shipped_at DATETIME DEFAULT NULL AFTER shipping_label_url",
    "ALTER TABLE orders ADD COLUMN platform_fee_percent DECIMAL(5,2) NOT NULL DEFAULT 5.00 AFTER product_total",
    "ALTER TABLE orders ADD COLUMN platform_fee_amount DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER platform_fee_percent",
    "ALTER TABLE orders ADD COLUMN seller_net_payout DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER platform_fee_amount",
    "ALTER TABLE orders ADD COLUMN return_shipping_cost DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER shipping_cost",
    "ALTER TABLE orders ADD COLUMN return_fee_charged TINYINT(1) NOT NULL DEFAULT 0 AFTER return_shipping_cost",
    "ALTER TABLE orders ADD COLUMN return_requested TINYINT(1) NOT NULL DEFAULT 0 AFTER return_fee_charged",
    "ALTER TABLE orders ADD COLUMN return_reason TEXT DEFAULT NULL AFTER return_requested",
    "ALTER TABLE orders ADD COLUMN returned_at DATETIME DEFAULT NULL AFTER return_reason",
    "ALTER TABLE orders ADD COLUMN cancel_requested TINYINT(1) NOT NULL DEFAULT 0 AFTER returned_at",
    "ALTER TABLE orders ADD COLUMN cancel_request_status ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none' AFTER cancel_requested",
    "ALTER TABLE orders ADD COLUMN cancel_reason TEXT DEFAULT NULL AFTER cancel_request_status",
    "ALTER TABLE orders ADD COLUMN cancel_admin_note TEXT DEFAULT NULL AFTER cancel_reason",
    "ALTER TABLE orders ADD COLUMN cancel_requested_at DATETIME DEFAULT NULL AFTER cancel_admin_note",
    "ALTER TABLE orders ADD COLUMN cancel_resolved_at DATETIME DEFAULT NULL AFTER cancel_requested_at",
    "ALTER TABLE orders ADD COLUMN cancelled_at DATETIME DEFAULT NULL AFTER cancel_resolved_at",
    "ALTER TABLE orders ADD COLUMN return_unboxing_video TEXT DEFAULT NULL AFTER return_reason",
    "ALTER TABLE orders ADD COLUMN return_status ENUM('none', 'requested', 'approved', 'rejected') NOT NULL DEFAULT 'none' AFTER return_unboxing_video",
    "ALTER TABLE orders ADD COLUMN appeal_status ENUM('none', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'none' AFTER return_status",
    "ALTER TABLE orders ADD COLUMN appeal_reason TEXT DEFAULT NULL AFTER appeal_status",
    "ALTER TABLE orders ADD COLUMN appeal_resi_photo TEXT DEFAULT NULL AFTER appeal_reason",
    "ALTER TABLE orders ADD COLUMN appeal_item_photo TEXT DEFAULT NULL AFTER appeal_resi_photo",
    "ALTER TABLE orders ADD COLUMN appeal_packing_video TEXT DEFAULT NULL AFTER appeal_item_photo",
    "ALTER TABLE orders ADD COLUMN appeal_submitted_at DATETIME DEFAULT NULL AFTER appeal_packing_video",
    "ALTER TABLE orders ADD COLUMN appeal_admin_note TEXT DEFAULT NULL AFTER appeal_submitted_at",
    "ALTER TABLE orders ADD COLUMN appeal_resolved_at DATETIME DEFAULT NULL AFTER appeal_admin_note",
    "ALTER TABLE orders ADD COLUMN escrow_status ENUM('none', 'held_return', 'held_dispute', 'released_buyer', 'released_seller') NOT NULL DEFAULT 'none' AFTER appeal_resolved_at",
    "ALTER TABLE orders ADD COLUMN return_received_at DATETIME DEFAULT NULL AFTER escrow_status",
  ];
  for (const sql of orderColumns) {
    try {
      await db.query(sql);
      if (sql.includes("ADD COLUMN stock_deducted")) {
        await db.query(
          "UPDATE orders SET stock_deducted = 1 WHERE status != 'cancelled' AND (payment_status = 'paid' OR payment_type IN ('balance', 'cod'))",
        );
      }
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
    }
  }

  const orderIndexes = [
    "ALTER TABLE orders ADD INDEX idx_orders_payment_reference (payment_reference)",
    "ALTER TABLE orders ADD INDEX idx_orders_buyer_idempotency (buyer_id, idempotency_key)",
  ];
  for (const idxSql of orderIndexes) {
    try {
      await db.query(idxSql);
    } catch (e) {
      if (e.code !== "ER_DUP_KEYNAME") throw e;
    }
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS user_addresses (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      label VARCHAR(60) NOT NULL DEFAULT 'Rumah',
      recipient_name VARCHAR(120) NOT NULL,
      recipient_phone VARCHAR(30) NOT NULL,
      province_id VARCHAR(32) DEFAULT NULL,
      province_name VARCHAR(120) DEFAULT NULL,
      city_id VARCHAR(32) DEFAULT NULL,
      city_name VARCHAR(120) DEFAULT NULL,
      district_id VARCHAR(32) DEFAULT NULL,
      district_name VARCHAR(120) DEFAULT NULL,
      destination_id VARCHAR(32) DEFAULT NULL,
      destination_label VARCHAR(255) DEFAULT NULL,
      address_detail TEXT NOT NULL,
      is_default TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_user_addresses_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS doku_payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      invoice_number VARCHAR(100) UNIQUE NOT NULL,
      buyer_id INT NOT NULL,
      order_ids TEXT NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      channel VARCHAR(30) NOT NULL DEFAULT 'all',
      payment_channel_name VARCHAR(100) DEFAULT NULL,
      token_id VARCHAR(150) DEFAULT NULL,
      payment_url TEXT DEFAULT NULL,
      status ENUM('pending', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'pending',
      expired_at DATETIME DEFAULT NULL,
      paid_at DATETIME DEFAULT NULL,
      doku_response LONGTEXT DEFAULT NULL,
      callback_payload LONGTEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_doku_buyer (buyer_id),
      INDEX idx_doku_status (status),
      FOREIGN KEY (buyer_id) REFERENCES users(id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  const [commissionRows] = await db.query(
    "SELECT `value` FROM settings WHERE `key` = 'marketplace_commission_rate' LIMIT 1",
  );
  if (!commissionRows.length) {
    await db.query(
      "INSERT IGNORE INTO settings (`key`, `value`) VALUES ('marketplace_commission_rate', '5')",
    );
  }
};

const ensureSellerWithdrawSchema = async () => {
  const userColumns = [
    "ALTER TABLE users ADD COLUMN bank_name VARCHAR(100) DEFAULT NULL AFTER store_origin_label",
    "ALTER TABLE users ADD COLUMN bank_account_number VARCHAR(50) DEFAULT NULL AFTER bank_name",
    "ALTER TABLE users ADD COLUMN bank_account_name VARCHAR(100) DEFAULT NULL AFTER bank_account_number",
    "ALTER TABLE users ADD COLUMN withdraw_pin VARCHAR(255) DEFAULT NULL AFTER bank_account_name",
  ];
  for (const sql of userColumns) {
    try {
      await db.query(sql);
    } catch (e) {
      if (e.code !== "ER_DUP_FIELDNAME") throw e;
    }
  }

  const [[btCol]] = await db.query(
    `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'balance_transactions' AND COLUMN_NAME = 'type'`,
  );
  if (btCol && String(btCol.DATA_TYPE).toLowerCase() === "enum") {
    await db.query(`
      ALTER TABLE balance_transactions
      MODIFY type ENUM('topup', 'purchase', 'payout', 'refund', 'adjustment', 'withdraw') NOT NULL
    `);
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS withdraw_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      bank_name VARCHAR(100) NOT NULL,
      bank_account_number VARCHAR(50) NOT NULL,
      bank_account_name VARCHAR(100) NOT NULL,
      status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
      admin_note TEXT DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_withdraw_user (user_id),
      INDEX idx_withdraw_status (status),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
};


// Composite indexes untuk query super cepat saat traffic / ratusan ribu - jutaan data
const ensurePerformanceIndexes = async () => {
  const indexes = [
    "ALTER TABLE orders ADD INDEX idx_orders_buyer_created (buyer_id, created_at)",
    "ALTER TABLE orders ADD INDEX idx_orders_seller_created (seller_id, created_at)",
    "ALTER TABLE orders ADD INDEX idx_orders_status_created (status, created_at)",
    "ALTER TABLE orders ADD INDEX idx_orders_komerce_no (komerce_order_no)",
    "ALTER TABLE orders ADD INDEX idx_orders_cancel_req (cancel_requested, cancel_request_status)",
    "ALTER TABLE orders ADD INDEX idx_orders_appeal_status (appeal_status)",
    "ALTER TABLE orders ADD INDEX idx_orders_return_req (return_requested)",
    "ALTER TABLE order_items ADD INDEX idx_order_items_order (order_id)",
    "ALTER TABLE order_items ADD INDEX idx_order_items_product (product_id)",
    "ALTER TABLE products ADD INDEX idx_products_status_created (status, created_at)",
    "ALTER TABLE products ADD INDEX idx_products_seller_status (seller_id, status)",
    "ALTER TABLE products ADD INDEX idx_products_category_status (category_id, status)",
    "ALTER TABLE product_variants ADD INDEX idx_variants_product (product_id)",
    "ALTER TABLE balance_transactions ADD INDEX idx_bal_tx_user_created (user_id, created_at)",
    "ALTER TABLE chat_messages ADD INDEX idx_chat_msg_conv_created (conversation_id, created_at)",
    "ALTER TABLE users ADD INDEX idx_users_role (role)",
  ];
  for (const sql of indexes) {
    try {
      await db.query(sql);
    } catch (e) {
      if (
        e.code !== "ER_DUP_KEYNAME" &&
        e.code !== "ER_NO_SUCH_TABLE" &&
        e.code !== "ER_KEY_COLUMN_DOES_NOT_EXITS"
      ) {
        logger.warn("DB_INDEX", "Skipped index creation", { sql, error: e.message });
      }
    }
  }
};

const initDatabaseSchema = async () => {
  await Promise.all([
    ensureOtpTable(),
    ensureEmailVerifiedColumn(),
    ensurePasswordResetsTable(),
    ensureDokuAndShippingSchema(),
    ensureSellerWithdrawSchema(),
  ]);
  await ensurePerformanceIndexes();
};

module.exports = {
  ensureOtpTable,
  ensurePasswordResetsTable,
  ensureEmailVerifiedColumn,
  ensureDokuAndShippingSchema,
  ensureSellerWithdrawSchema,
  ensurePerformanceIndexes,
  initDatabaseSchema,
};
