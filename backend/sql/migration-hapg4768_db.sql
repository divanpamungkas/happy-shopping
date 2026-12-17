-- Migrasi Gabungan untuk Database `hapg4768_db`
ALTER TABLE `orders`
  MODIFY `payment_type` ENUM('balance', 'cod', 'transfer', 'doku', 'doku_va', 'doku_qris') NOT NULL DEFAULT 'balance';

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'payment_status'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `payment_status` ENUM(\'unpaid\',\'paid\',\'failed\',\'expired\') NOT NULL DEFAULT \'unpaid\' AFTER `payment_type`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'payment_reference'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `payment_reference` VARCHAR(100) DEFAULT NULL AFTER `payment_status`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'payment_channel'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `payment_channel` VARCHAR(100) DEFAULT NULL AFTER `payment_reference`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'payment_url'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `payment_url` TEXT DEFAULT NULL AFTER `payment_channel`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'paid_at'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `paid_at` DATETIME DEFAULT NULL AFTER `payment_url`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'destination_label'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `destination_label` VARCHAR(255) DEFAULT NULL AFTER `destination_id`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'stock_deducted'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `stock_deducted` TINYINT(1) NOT NULL DEFAULT 0 AFTER `payment_status`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'idempotency_key'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `idempotency_key` VARCHAR(100) DEFAULT NULL AFTER `order_number`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'tracking_number'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `tracking_number` VARCHAR(100) DEFAULT NULL AFTER `shipping_etd`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'komerce_order_no'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `komerce_order_no` VARCHAR(100) DEFAULT NULL AFTER `tracking_number`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'shipping_label_url'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `shipping_label_url` TEXT DEFAULT NULL AFTER `komerce_order_no`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'shipped_at'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD COLUMN `shipped_at` DATETIME DEFAULT NULL AFTER `shipping_label_url`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_payment_reference'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD INDEX `idx_orders_payment_reference` (`payment_reference`)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_buyer_idempotency'),
  'SELECT 1',
  'ALTER TABLE `orders` ADD INDEX `idx_orders_buyer_idempotency` (`buyer_id`, `idempotency_key`)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `orders`
SET `payment_status` = 'paid', `paid_at` = COALESCE(`paid_at`, `order_date`)
WHERE `payment_type` = 'balance' AND `status` != 'cancelled';

UPDATE `orders`
SET `stock_deducted` = 1
WHERE `status` != 'cancelled' AND (`payment_status` = 'paid' OR `payment_type` IN ('balance', 'cod'));

CREATE TABLE IF NOT EXISTS `doku_payments` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `invoice_number` VARCHAR(100) UNIQUE NOT NULL,
  `buyer_id` INT NOT NULL,
  `order_ids` TEXT NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `channel` VARCHAR(30) NOT NULL DEFAULT 'all',
  `payment_channel_name` VARCHAR(100) DEFAULT NULL,
  `token_id` VARCHAR(150) DEFAULT NULL,
  `payment_url` TEXT DEFAULT NULL,
  `status` ENUM('pending', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'pending',
  `expired_at` DATETIME DEFAULT NULL,
  `paid_at` DATETIME DEFAULT NULL,
  `doku_response` LONGTEXT DEFAULT NULL,
  `callback_payload` LONGTEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_doku_buyer` (`buyer_id`),
  INDEX `idx_doku_status` (`status`),
  FOREIGN KEY (`buyer_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'bank_name'),
  'SELECT 1',
  'ALTER TABLE `users` ADD COLUMN `bank_name` VARCHAR(100) DEFAULT NULL AFTER `store_origin_label`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'bank_account_number'),
  'SELECT 1',
  'ALTER TABLE `users` ADD COLUMN `bank_account_number` VARCHAR(50) DEFAULT NULL AFTER `bank_name`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'bank_account_name'),
  'SELECT 1',
  'ALTER TABLE `users` ADD COLUMN `bank_account_name` VARCHAR(100) DEFAULT NULL AFTER `bank_account_number`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
  EXISTS(SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'withdraw_pin'),
  'SELECT 1',
  'ALTER TABLE `users` ADD COLUMN `withdraw_pin` VARCHAR(255) DEFAULT NULL AFTER `bank_account_name`'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS `withdraw_requests` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `bank_name` VARCHAR(100) NOT NULL,
  `bank_account_number` VARCHAR(50) NOT NULL,
  `bank_account_name` VARCHAR(100) NOT NULL,
  `status` ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  `admin_note` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_withdraw_user` (`user_id`),
  INDEX `idx_withdraw_status` (`status`),
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
