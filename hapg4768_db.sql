-- phpMyAdmin SQL Dump
-- version 5.2.3
-- https://www.phpmyadmin.net/
--
-- Host: localhost:3306
-- Generation Time: Dec 17, 2026 at 01:23 PM
-- Server version: 11.4.13-MariaDB-cll-lve
-- PHP Version: 8.4.28

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `hapg4768_db`
--

-- --------------------------------------------------------

--
-- Table structure for table `admin_wallet_accounts`
--

CREATE TABLE `admin_wallet_accounts` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `category` varchar(50) NOT NULL,
  `account_name` varchar(100) NOT NULL,
  `balance` decimal(15,2) NOT NULL DEFAULT 0.00,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `admin_wallet_accounts`
--

INSERT INTO `admin_wallet_accounts` (`id`, `category`, `account_name`, `balance`, `is_active`, `created_at`, `updated_at`) VALUES
(1, 'commission', 'Komisi Admin', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(2, 'shipping', 'Dana Ongkir', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(3, 'cod', 'Dana COD', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(4, 'seller', 'Dana Seller', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(5, 'tax', 'Dana Pajak', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(6, 'gateway', 'Biaya Payment Gateway', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(7, 'administration', 'Biaya Administrasi', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(8, 'other', 'Dana Lainnya', 0.00, 1, '2026-11-05 14:19:15', '2026-11-05 14:19:15'),
(9, 'buyer_funds', 'Dana Titipan Pembeli', 110000.00, 1, '2026-11-06 19:38:53', '2026-12-16 21:47:05'),
(10, 'order_held', 'Dana Pesanan Tertahan', 0.00, 1, '2026-11-06 19:38:53', '2026-11-06 19:38:53');

-- --------------------------------------------------------

--
-- Table structure for table `admin_wallet_ledger`
--

CREATE TABLE `admin_wallet_ledger` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `category` varchar(50) NOT NULL,
  `direction` enum('in','out') NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `balance_before` decimal(15,2) NOT NULL,
  `balance_after` decimal(15,2) NOT NULL,
  `reference_type` varchar(50) DEFAULT NULL,
  `reference_id` varchar(100) DEFAULT NULL,
  `idempotency_key` varchar(150) NOT NULL,
  `actor_id` int(11) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `admin_wallet_ledger`
--

INSERT INTO `admin_wallet_ledger` (`id`, `category`, `direction`, `amount`, `balance_before`, `balance_after`, `reference_type`, `reference_id`, `idempotency_key`, `actor_id`, `description`, `created_at`) VALUES
(1, 'buyer_funds', 'in', 10000.00, 0.00, 10000.00, 'topup', '1', 'topup-approved-1', 51, 'Dana titipan pembeli dari Top Up', '2026-11-07 20:07:31'),
(2, 'buyer_funds', 'in', 100000.00, 10000.00, 110000.00, 'topup', '2', 'topup-approved-2', 51, 'Dana titipan pembeli dari Top Up', '2026-12-16 21:47:05');

-- --------------------------------------------------------

--
-- Table structure for table `balance_transactions`
--

CREATE TABLE `balance_transactions` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `type` varchar(50) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `balance_before` decimal(15,2) NOT NULL,
  `balance_after` decimal(15,2) NOT NULL,
  `reference` varchar(100) DEFAULT NULL,
  `note` text DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `balance_transactions`
--

INSERT INTO `balance_transactions` (`id`, `user_id`, `type`, `amount`, `balance_before`, `balance_after`, `reference`, `note`, `created_at`) VALUES
(1, 53, 'adjustment', 1000.00, 0.00, 1000.00, 'ADMIN-ADJ-20261105122010-2FBCB24F', 'penysesuian', '2026-11-05 12:20:10'),
(2, 53, 'adjustment', -500.00, 1000.00, 500.00, 'ADMIN-ADJ-20261105122350-B34C6FB7', 'penyesuaian', '2026-11-05 12:23:50'),
(3, 52, 'topup', 10000.00, 0.00, 10000.00, 'TOPUP-1', 'Topup saldo disetujui admin', '2026-11-07 20:07:31'),
(4, 53, 'topup', 100000.00, 500.00, 100500.00, 'TOPUP-2', 'Topup saldo disetujui admin', '2026-12-16 21:47:05'),
(5, 53, 'purchase', -27600.00, 100500.00, 72900.00, 'HS-20261216-2894', 'Pembelian HS-20261216-2894', '2026-12-16 21:56:27'),
(6, 53, 'refund', 27600.00, 72900.00, 100500.00, 'HS-20261216-2894', 'Refund HS-20261216-2894', '2026-12-16 22:19:45'),
(7, 53, 'purchase', -72600.00, 100500.00, 27900.00, 'HS-20261216-6594', 'Pembelian HS-20261216-6594', '2026-12-16 22:20:33');

-- --------------------------------------------------------

--
-- Table structure for table `banners`
--

CREATE TABLE `banners` (
  `id` int(11) NOT NULL,
  `title` varchar(200) NOT NULL,
  `subtitle` varchar(200) DEFAULT NULL,
  `image` varchar(255) NOT NULL,
  `link_url` varchar(255) DEFAULT NULL,
  `sort_order` int(11) DEFAULT 0,
  `is_active` tinyint(4) DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `categories`
--

CREATE TABLE `categories` (
  `id` int(11) NOT NULL,
  `name` varchar(100) NOT NULL,
  `slug` varchar(100) NOT NULL,
  `icon` varchar(100) DEFAULT NULL,
  `is_active` tinyint(4) DEFAULT 1,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `categories`
--

INSERT INTO `categories` (`id`, `name`, `slug`, `icon`, `is_active`, `created_at`) VALUES
(1, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(2, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(3, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(4, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(5, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(6, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(7, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(8, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(9, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(10, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(11, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(12, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(13, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06'),
(14, 'Perlengkapan rumah tangga', 'perlengkapan-rumah-tangga', 'Biru', 1, '2026-09-29 06:50:06');

-- --------------------------------------------------------

--
-- Table structure for table `chat_conversations`
--

CREATE TABLE `chat_conversations` (
  `id` int(11) NOT NULL,
  `buyer_id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `product_id` int(11) DEFAULT NULL,
  `last_message` text DEFAULT NULL,
  `last_message_at` timestamp NULL DEFAULT current_timestamp(),
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `chat_conversations`
--

INSERT INTO `chat_conversations` (`id`, `buyer_id`, `seller_id`, `product_id`, `last_message`, `last_message_at`, `created_at`, `updated_at`) VALUES
(1, 53, 52, 32, 'Masih ada kah', '2026-11-21 10:24:00', '2026-11-03 11:01:48', '2026-11-03 11:01:48'),
(2, 54, 52, 32, 'iya pa can', '2026-11-10 09:23:36', '2026-11-04 21:38:33', '2026-11-04 21:38:33'),
(3, 52, 52, 32, 'Bil', '2026-11-06 21:32:20', '2026-11-06 21:32:05', '2026-11-06 21:32:05'),
(4, 56, 52, 36, 'tumbujiwo hernawan ada chandra', '2026-12-14 22:08:35', '2026-12-14 22:00:06', '2026-12-14 22:00:06');

-- --------------------------------------------------------

--
-- Table structure for table `chat_messages`
--

CREATE TABLE `chat_messages` (
  `id` int(11) NOT NULL,
  `conversation_id` int(11) NOT NULL,
  `sender_id` int(11) NOT NULL,
  `message` text NOT NULL,
  `original_message` text DEFAULT NULL,
  `is_filtered` tinyint(4) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `chat_messages`
--

INSERT INTO `chat_messages` (`id`, `conversation_id`, `sender_id`, `message`, `original_message`, `is_filtered`, `created_at`, `updated_at`) VALUES
(1, 1, 6, 'apa ini ready ?', 'apa ini ready ?', 0, '2026-06-25 06:36:49', NULL),
(2, 2, 6, 'apa ini ready', 'apa ini ready ', 0, '2026-06-25 06:38:42', NULL),
(3, 2, 3, 'ready kak silahkan di order ya', 'ready kak silahkan di order ya', 0, '2026-06-25 06:39:25', NULL),
(4, 1, 53, 'bil', 'bil', 0, '2026-11-03 11:01:58', '2026-11-03 11:01:58'),
(5, 1, 52, 'Iya', 'Iya', 0, '2026-11-03 11:02:46', '2026-11-03 11:02:46'),
(6, 2, 54, 'Halo', 'Halo', 0, '2026-11-04 21:38:43', '2026-11-04 21:38:43'),
(7, 1, 53, 'Ada kah', 'Ada kah', 0, '2026-11-05 21:36:45', '2026-11-05 21:36:45'),
(8, 3, 52, 'Bil', 'Bil', 0, '2026-11-06 21:32:20', '2026-11-06 21:32:20'),
(9, 2, 52, 'iya pa can', 'iya pa can', 0, '2026-11-10 09:23:36', '2026-11-10 09:23:36'),
(10, 1, 53, 'Tes', 'Tes', 0, '2026-11-13 07:47:10', '2026-11-13 07:47:10'),
(11, 1, 52, 'ya', 'ya', 0, '2026-11-13 07:47:31', '2026-11-13 07:47:31'),
(12, 1, 53, 'Masih ada kah', 'Masih ada kah', 0, '2026-11-21 10:24:00', '2026-11-21 10:24:00'),
(13, 4, 56, 'Halo bro', 'Halo bro', 0, '2026-12-14 22:00:18', '2026-12-14 22:00:18'),
(14, 4, 56, 'Halo lagi', 'Halo lagi', 0, '2026-12-14 22:00:58', '2026-12-14 22:00:58'),
(15, 4, 52, 'iya', 'iya', 0, '2026-12-14 22:01:19', '2026-12-14 22:01:19'),
(16, 4, 52, 'ready kak mau pesan apa', 'ready kak mau pesan apa', 0, '2026-12-14 22:01:52', '2026-12-14 22:01:52'),
(17, 4, 56, 'Ini nomer HP nya nol lapan sembilan tiga empat', 'Ini nomer HP nya nol lapan sembilan tiga empat ', 0, '2026-12-14 22:03:19', '2026-12-14 22:03:19'),
(18, 4, 52, '0.8.5.3.5.0.5.3.4.5.5.5', '0.8.5.3.5.0.5.3.4.5.5.5', 0, '2026-12-14 22:03:44', '2026-12-14 22:03:44'),
(19, 4, 56, '0.8.1.2.4.0.5.6.7.3.2.8', '0.8.1.2.4.0.5.6.7.3.2.8', 0, '2026-12-14 22:04:57', '2026-12-14 22:04:57'),
(20, 4, 52, 'tumbujiwo hernawan ada chandra', 'tumbujiwo hernawan ada chandra', 0, '2026-12-14 22:08:35', '2026-12-14 22:08:35');

-- --------------------------------------------------------

--
-- Table structure for table `checkout_payments`
--

CREATE TABLE `checkout_payments` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `payment_number` varchar(60) NOT NULL,
  `buyer_id` int(11) NOT NULL,
  `provider` varchar(30) NOT NULL DEFAULT 'ipaymu',
  `payment_method` varchar(30) DEFAULT NULL,
  `amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `order_ids` text DEFAULT NULL,
  `checkout_payload` mediumtext DEFAULT NULL,
  `provider_transaction_id` varchar(100) DEFAULT NULL,
  `payment_url` text DEFAULT NULL,
  `status` enum('pending','paid','failed','expired') NOT NULL DEFAULT 'pending',
  `expired_at` datetime DEFAULT NULL,
  `paid_at` datetime DEFAULT NULL,
  `callback_payload` mediumtext DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `doku_webhook_events`
--

CREATE TABLE `doku_webhook_events` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `provider` varchar(20) NOT NULL DEFAULT 'doku',
  `request_id` varchar(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `request_timestamp` varchar(50) NOT NULL,
  `request_target` varchar(255) NOT NULL,
  `payload` mediumtext NOT NULL,
  `payload_hash` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `signature_valid` tinyint(1) NOT NULL DEFAULT 0,
  `status` enum('received','processing','processed','ignored','failed') NOT NULL DEFAULT 'received',
  `attempts` int(10) UNSIGNED NOT NULL DEFAULT 0,
  `received_at` datetime NOT NULL DEFAULT current_timestamp(),
  `processed_at` datetime DEFAULT NULL,
  `last_error` text DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `knex_migrations`
--

CREATE TABLE `knex_migrations` (
  `id` int(10) UNSIGNED NOT NULL,
  `name` varchar(255) DEFAULT NULL,
  `batch` int(11) DEFAULT NULL,
  `migration_time` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

-- --------------------------------------------------------

--
-- Table structure for table `knex_migrations_lock`
--

CREATE TABLE `knex_migrations_lock` (
  `index` int(10) UNSIGNED NOT NULL,
  `is_locked` int(11) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=latin1 COLLATE=latin1_swedish_ci;

--
-- Dumping data for table `knex_migrations_lock`
--

INSERT INTO `knex_migrations_lock` (`index`, `is_locked`) VALUES
(1, 0);

-- --------------------------------------------------------

--
-- Table structure for table `orders`
--

CREATE TABLE `orders` (
  `id` int(11) NOT NULL,
  `order_number` varchar(50) NOT NULL,
  `buyer_id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `total_amount` decimal(12,2) NOT NULL,
  `product_total` decimal(12,2) NOT NULL DEFAULT 0.00,
  `status` enum('pending','processing','shipped','delivered','completed','cancelled') NOT NULL DEFAULT 'pending',
  `payment_type` enum('balance','cod','transfer','doku') NOT NULL DEFAULT 'balance',
  `checkout_payment_id` bigint(20) UNSIGNED DEFAULT NULL,
  `balance_used` decimal(12,2) NOT NULL DEFAULT 0.00,
  `seller_payout_status` enum('pending','released') NOT NULL DEFAULT 'pending',
  `shipping_address` text NOT NULL,
  `recipient_name` varchar(100) DEFAULT NULL,
  `recipient_phone` varchar(20) DEFAULT NULL,
  `notes` text DEFAULT NULL,
  `order_date` datetime NOT NULL,
  `shipping_cost` decimal(10,2) NOT NULL DEFAULT 0.00,
  `shipping_courier` varchar(50) DEFAULT NULL,
  `shipping_service` varchar(50) DEFAULT NULL,
  `shipping_etd` varchar(50) DEFAULT NULL,
  `tracking_number` varchar(100) DEFAULT NULL,
  `shipped_at` datetime DEFAULT NULL,
  `shipping_cod` tinyint(4) NOT NULL DEFAULT 0,
  `destination_id` varchar(20) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `orders`
--

INSERT INTO `orders` (`id`, `order_number`, `buyer_id`, `seller_id`, `total_amount`, `product_total`, `status`, `payment_type`, `checkout_payment_id`, `balance_used`, `seller_payout_status`, `shipping_address`, `recipient_name`, `recipient_phone`, `notes`, `order_date`, `shipping_cost`, `shipping_courier`, `shipping_service`, `shipping_etd`, `tracking_number`, `shipped_at`, `shipping_cod`, `destination_id`, `created_at`) VALUES
(19, 'HS-20261110-2174', 53, 52, 112600.00, 100000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '081990303299', 'Warung ijo', '2026-11-10 22:16:18', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-10 22:16:18'),
(21, 'HS-20261113-7942', 53, 52, 341300.00, 290000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-13 07:53:42', 51300.00, 'ide', 'STD', '1-2 day', NULL, NULL, 1, '4575', '2026-11-13 07:53:42'),
(23, 'HS-20261113-3839', 53, 52, 112600.00, 100000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-13 09:33:27', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-13 09:33:27'),
(24, 'HS-20261113-7831', 53, 52, 341300.00, 290000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-13 22:01:45', 51300.00, 'ide', 'STD', '1-2 day', NULL, NULL, 1, '4575', '2026-11-13 22:01:45'),
(25, 'HS-20261114-9675', 53, 52, 112600.00, 100000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-14 07:11:53', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-14 07:11:53'),
(27, 'HS-20261117-4970', 53, 52, 132600.00, 120000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-17 00:24:00', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-17 00:24:00'),
(29, 'HS-20261120-2324', 53, 52, 32600.00, 20000.00, 'pending', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-20 11:17:11', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-20 11:17:11'),
(30, 'HS-20261121-5447', 53, 52, 341300.00, 290000.00, 'pending', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-21 23:55:16', 51300.00, 'ide', 'STD', '1-2 day', NULL, NULL, 1, '4575', '2026-11-21 23:55:16'),
(31, 'HS-20261122-1959', 53, 52, 112600.00, 100000.00, 'processing', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-22 19:42:28', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-22 19:42:28'),
(33, 'HS-20261124-5495', 53, 52, 27600.00, 15000.00, 'shipped', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-11-24 20:32:26', 12600.00, 'ide', 'IDlite', '1-2 day', 'HS-20261124-5495', '2026-11-25 12:33:45', 1, '4575', '2026-11-24 20:32:26'),
(35, 'HS-20261128-7823', 53, 52, 32600.00, 20000.00, 'processing', 'cod', NULL, 0.00, 'pending', 'HALONG KABUPATEN BALANGAN', 'Dilan', '087895363661', NULL, '2026-11-28 09:20:49', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-11-28 09:20:49'),
(37, 'HS-20261128-9729', 53, 52, 341300.00, 290000.00, 'shipped', 'cod', NULL, 0.00, 'pending', 'HALONG KABUPATEN BALANGAN', 'Dilan', '081990303299', NULL, '2026-11-28 10:53:45', 51300.00, 'ide', 'STD', '1-2 day', 'HS-20261128-9729', '2026-12-05 05:55:28', 1, '4575', '2026-11-28 10:53:45'),
(38, 'HS-20261214-9095', 56, 52, 67000.00, 60000.00, 'processing', 'cod', NULL, 0.00, 'pending', 'Banjarmasin', 'Adi Candra', '08134072129', NULL, '2026-12-14 21:57:59', 7000.00, 'pos', 'Pos Reguler', '2 day', NULL, NULL, 1, '2373', '2026-12-14 21:57:59'),
(42, 'HS-20261216-4409', 53, 52, 32600.00, 20000.00, 'pending', 'cod', NULL, 0.00, 'pending', 'halong kabupaten balangan', 'Dilan', '081990303299', NULL, '2026-12-16 01:44:29', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-12-16 01:44:29'),
(44, 'HS-20261216-1171', 53, 52, 27600.00, 15000.00, 'pending', 'cod', NULL, 0.00, 'pending', 'halong kabupaten balangan', 'Dilan', '087895363661', NULL, '2026-12-16 08:40:42', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-12-16 08:40:42'),
(46, 'HS-20261216-3534', 53, 52, 32600.00, 20000.00, 'cancelled', 'cod', NULL, 0.00, 'pending', 'halong kabupaten balangan', 'Dilan', '081990303299', NULL, '2026-12-16 08:47:40', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-12-16 08:47:40'),
(47, 'HS-20261216-2894', 53, 52, 27600.00, 15000.00, 'cancelled', 'balance', NULL, 27600.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-12-16 21:56:27', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 0, '4575', '2026-12-16 21:56:27'),
(48, 'HS-20261216-6594', 53, 52, 72600.00, 60000.00, 'pending', 'balance', NULL, 72600.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-12-16 22:20:33', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 0, '4575', '2026-12-16 22:20:33'),
(49, 'HS-20261216-7470', 53, 52, 32600.00, 20000.00, 'pending', 'cod', NULL, 0.00, 'pending', 'Halong kabupaten balangan', 'Dilan', '085350534555', NULL, '2026-12-16 22:56:58', 12600.00, 'ide', 'IDlite', '1-2 day', NULL, NULL, 1, '4575', '2026-12-16 22:56:58'),
(50, 'HS-20261217-1008', 57, 52, 384500.00, 290000.00, 'pending', 'cod', NULL, 0.00, 'pending', 'Pandak Rt02/03, Colo, Dawe, Kudus, Jawa Tengah', 'divan', '081226594919', NULL, '2026-12-17 11:25:18', 94500.00, 'pos', 'POS KARGO', '7-14 day', NULL, NULL, 1, '65282', '2026-12-17 11:25:18');

-- --------------------------------------------------------

--
-- Table structure for table `order_disputes`
--

CREATE TABLE `order_disputes` (
  `id` int(11) NOT NULL,
  `order_id` int(11) NOT NULL,
  `buyer_id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `reason` text NOT NULL,
  `evidence` text DEFAULT NULL,
  `status` enum('open','investigating','resolved_buyer','resolved_seller','closed') NOT NULL DEFAULT 'open',
  `admin_note` text DEFAULT NULL,
  `resolved_by` int(11) DEFAULT NULL,
  `resolved_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `order_finances`
--

CREATE TABLE `order_finances` (
  `id` int(11) NOT NULL,
  `order_id` int(11) NOT NULL,
  `buyer_id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `product_total` decimal(15,2) NOT NULL DEFAULT 0.00,
  `shipping_cost` decimal(15,2) NOT NULL DEFAULT 0.00,
  `commission_rate` decimal(7,4) NOT NULL DEFAULT 5.0000,
  `commission_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `shipping_vat_rate` decimal(7,4) NOT NULL DEFAULT 11.0000,
  `shipping_vat_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `cod_fee` decimal(15,2) NOT NULL DEFAULT 0.00,
  `gateway_fee` decimal(15,2) NOT NULL DEFAULT 0.00,
  `other_fee` decimal(15,2) NOT NULL DEFAULT 0.00,
  `seller_net_amount` decimal(15,2) NOT NULL DEFAULT 0.00,
  `status` enum('held','released','disputed') NOT NULL DEFAULT 'held',
  `shipped_at` datetime DEFAULT NULL,
  `received_at` datetime DEFAULT NULL,
  `auto_release_at` datetime DEFAULT NULL,
  `released_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `order_finances`
--

INSERT INTO `order_finances` (`id`, `order_id`, `buyer_id`, `seller_id`, `product_total`, `shipping_cost`, `commission_rate`, `commission_amount`, `shipping_vat_rate`, `shipping_vat_amount`, `cod_fee`, `gateway_fee`, `other_fee`, `seller_net_amount`, `status`, `shipped_at`, `received_at`, `auto_release_at`, `released_at`, `created_at`, `updated_at`) VALUES
(2, 19, 53, 52, 100000.00, 12600.00, 5.0000, 5000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 93614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-10 22:16:18', NULL),
(4, 21, 53, 52, 290000.00, 51300.00, 5.0000, 14500.00, 11.0000, 5643.00, 0.00, 0.00, 0.00, 269857.00, 'held', NULL, NULL, NULL, NULL, '2026-11-13 07:53:42', NULL),
(6, 23, 53, 52, 100000.00, 12600.00, 5.0000, 5000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 93614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-13 09:33:27', NULL),
(7, 24, 53, 52, 290000.00, 51300.00, 5.0000, 14500.00, 11.0000, 5643.00, 0.00, 0.00, 0.00, 269857.00, 'held', NULL, NULL, NULL, NULL, '2026-11-13 22:01:45', NULL),
(8, 25, 53, 52, 100000.00, 12600.00, 5.0000, 5000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 93614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-14 07:11:53', NULL),
(10, 27, 53, 52, 120000.00, 12600.00, 5.0000, 6000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 112614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-17 00:24:00', NULL),
(12, 29, 53, 52, 20000.00, 12600.00, 5.0000, 1000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 17614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-20 11:17:11', NULL),
(13, 30, 53, 52, 290000.00, 51300.00, 5.0000, 14500.00, 11.0000, 5643.00, 0.00, 0.00, 0.00, 269857.00, 'held', NULL, NULL, NULL, NULL, '2026-11-21 23:55:16', NULL),
(14, 31, 53, 52, 100000.00, 12600.00, 5.0000, 5000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 93614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-22 19:42:28', NULL),
(16, 33, 53, 52, 15000.00, 12600.00, 5.0000, 750.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 12864.00, 'held', '2026-11-25 12:33:45', NULL, '2026-11-27 12:33:45', NULL, '2026-11-24 20:32:26', '2026-11-25 05:33:45'),
(18, 35, 53, 52, 20000.00, 12600.00, 5.0000, 1000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 17614.00, 'held', NULL, NULL, NULL, NULL, '2026-11-28 09:20:49', NULL),
(20, 37, 53, 52, 290000.00, 51300.00, 5.0000, 14500.00, 11.0000, 5643.00, 0.00, 0.00, 0.00, 269857.00, 'held', '2026-12-05 05:55:28', NULL, '2026-12-07 05:55:28', NULL, '2026-11-28 10:53:45', '2026-12-04 22:55:28'),
(21, 38, 56, 52, 60000.00, 7000.00, 5.0000, 3000.00, 11.0000, 770.00, 0.00, 0.00, 0.00, 56230.00, 'held', NULL, NULL, NULL, NULL, '2026-12-14 21:57:59', NULL),
(25, 42, 53, 52, 20000.00, 12600.00, 5.0000, 1000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 17614.00, 'held', NULL, NULL, NULL, NULL, '2026-12-16 01:44:29', NULL),
(27, 44, 53, 52, 15000.00, 12600.00, 5.0000, 750.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 12864.00, 'held', NULL, NULL, NULL, NULL, '2026-12-16 08:40:42', NULL),
(29, 46, 53, 52, 20000.00, 12600.00, 5.0000, 1000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 17614.00, 'held', NULL, NULL, NULL, NULL, '2026-12-16 08:47:40', NULL),
(30, 47, 53, 52, 15000.00, 12600.00, 5.0000, 750.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 12864.00, 'held', NULL, NULL, NULL, NULL, '2026-12-16 21:56:27', NULL),
(31, 48, 53, 52, 60000.00, 12600.00, 5.0000, 3000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 55614.00, 'held', NULL, NULL, NULL, NULL, '2026-12-16 22:20:33', NULL),
(32, 49, 53, 52, 20000.00, 12600.00, 5.0000, 1000.00, 11.0000, 1386.00, 0.00, 0.00, 0.00, 17614.00, 'held', NULL, NULL, NULL, NULL, '2026-12-16 22:56:58', NULL),
(33, 50, 57, 52, 290000.00, 94500.00, 5.0000, 14500.00, 11.0000, 10395.00, 0.00, 0.00, 0.00, 265105.00, 'held', NULL, NULL, NULL, NULL, '2026-12-17 11:25:18', NULL);

-- --------------------------------------------------------

--
-- Table structure for table `order_items`
--

CREATE TABLE `order_items` (
  `id` int(11) NOT NULL,
  `order_id` int(11) NOT NULL,
  `product_id` int(11) NOT NULL,
  `variant_id` int(11) NOT NULL,
  `sku` varchar(50) DEFAULT NULL,
  `product_name` varchar(200) NOT NULL,
  `model` varchar(100) DEFAULT NULL,
  `variant_name` varchar(100) DEFAULT NULL,
  `quantity` int(11) NOT NULL,
  `price` decimal(10,2) NOT NULL,
  `cost_price` decimal(10,2) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT NULL,
  `updated_at` timestamp NULL DEFAULT NULL,
  `weight` decimal(10,2) DEFAULT NULL,
  `length_cm` decimal(10,2) DEFAULT NULL,
  `width_cm` decimal(10,2) DEFAULT NULL,
  `height_cm` decimal(10,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `order_items`
--

INSERT INTO `order_items` (`id`, `order_id`, `product_id`, `variant_id`, `sku`, `product_name`, `model`, `variant_name`, `quantity`, `price`, `cost_price`, `created_at`, `updated_at`, `weight`, `length_cm`, `width_cm`, `height_cm`) VALUES
(8, 19, 33, 37, 'HSP-033-0037', 'Vitamin c satu box 10 strip', 'Vitamin c', 'Putih', 1, 100000.00, NULL, '2026-11-10 22:16:18', '2026-11-10 22:16:18', NULL, NULL, NULL, NULL),
(10, 21, 32, 36, 'HSP-032-0036', 'alkohol cap gajah 95% 100 ml satu dus 24 botol', 'alkohol cap gajah', '', 1, 290000.00, NULL, '2026-11-13 07:53:42', '2026-11-13 07:53:42', NULL, NULL, NULL, NULL),
(12, 23, 33, 37, 'HSP-033-0037', 'Vitamin c satu box 10 strip', 'Vitamin c', 'Putih', 1, 100000.00, NULL, '2026-11-13 09:33:27', '2026-11-13 09:33:27', NULL, NULL, NULL, NULL),
(13, 24, 32, 36, 'HSP-032-0036', 'alkohol cap gajah 95% 100 ml satu dus 24 botol', 'alkohol cap gajah', '', 1, 290000.00, NULL, '2026-11-13 22:01:45', '2026-11-13 22:01:45', NULL, NULL, NULL, NULL),
(14, 25, 33, 37, 'HSP-033-0037', 'Vitamin c satu box 10 strip', 'Vitamin c', 'Putih', 1, 100000.00, NULL, '2026-11-14 07:11:53', '2026-11-14 07:11:53', NULL, NULL, NULL, NULL),
(16, 27, 35, 39, 'HSP-035-0039', 'Komix satu pak', '', '', 2, 60000.00, NULL, '2026-11-17 00:24:00', '2026-11-17 00:24:00', NULL, NULL, NULL, NULL),
(18, 29, 37, 41, 'HSP-037-0041', 'Paracatamol satu box isii 10 strip', '', '', 1, 20000.00, NULL, '2026-11-20 11:17:11', '2026-11-20 11:17:11', NULL, NULL, NULL, NULL),
(19, 30, 32, 36, 'HSP-032-0036', 'alkohol cap gajah 95% 100 ml satu dus 24 botol', 'alkohol cap gajah', '', 1, 290000.00, NULL, '2026-11-21 23:55:16', '2026-11-21 23:55:16', NULL, NULL, NULL, NULL),
(20, 31, 33, 37, 'HSP-033-0037', 'Vitamin c satu box 10 strip', 'Vitamin c', 'Putih', 1, 100000.00, NULL, '2026-11-22 19:42:28', '2026-11-22 19:42:28', NULL, NULL, NULL, NULL),
(22, 33, 36, 40, 'HSP-036-0040', 'Minyak kayu putih', '', '', 1, 15000.00, NULL, '2026-11-24 20:32:26', '2026-11-24 20:32:26', NULL, NULL, NULL, NULL),
(24, 35, 37, 41, 'HSP-037-0041', 'Paracatamol satu box isii 10 strip', '', '', 1, 20000.00, NULL, '2026-11-28 09:20:49', '2026-11-28 09:20:49', NULL, NULL, NULL, NULL),
(26, 37, 32, 36, 'HSP-032-0036', 'alkohol cap gajah 95% 100 ml satu dus 24 botol', 'alkohol cap gajah', '', 1, 290000.00, NULL, '2026-11-28 10:53:45', '2026-11-28 10:53:45', NULL, NULL, NULL, NULL),
(27, 38, 37, 41, 'HSP-037-0041', 'Paracatamol satu box isii 10 strip', '', '', 3, 20000.00, NULL, '2026-12-14 21:57:59', '2026-12-14 21:57:59', 100.00, NULL, NULL, NULL),
(31, 42, 37, 41, 'HSP-037-0041', 'Paracatamol satu box isii 10 strip', '', '', 1, 20000.00, NULL, '2026-12-16 01:44:29', '2026-12-16 01:44:29', 100.00, NULL, NULL, NULL),
(33, 44, 36, 40, 'HSP-036-0040', 'Minyak kayu putih', '', '', 1, 15000.00, NULL, '2026-12-16 08:40:42', '2026-12-16 08:40:42', 100.00, NULL, NULL, NULL),
(35, 46, 37, 41, 'HSP-037-0041', 'Paracatamol satu box isii 10 strip', '', '', 1, 20000.00, NULL, '2026-12-16 08:47:40', '2026-12-16 08:47:40', 100.00, NULL, NULL, NULL),
(36, 47, 36, 40, 'HSP-036-0040', 'Minyak kayu putih', '', '', 1, 15000.00, NULL, '2026-12-16 21:56:27', '2026-12-16 21:56:27', 100.00, NULL, NULL, NULL),
(37, 48, 35, 39, 'HSP-035-0039', 'Komix satu pak', 'Komik', 'Biru', 1, 60000.00, NULL, '2026-12-16 22:20:33', '2026-12-16 22:20:33', 200.00, NULL, NULL, NULL),
(38, 49, 37, 41, 'HSP-037-0041', 'Paracatamol satu box isii 10 strip', '', '', 1, 20000.00, NULL, '2026-12-16 22:56:58', '2026-12-16 22:56:58', 100.00, NULL, NULL, NULL),
(39, 50, 32, 36, 'HSP-032-0036', 'alkohol cap gajah 95% 100 ml satu dus 24 botol', 'alkohol cap gajah', '', 1, 290000.00, NULL, '2026-12-17 11:25:18', '2026-12-17 11:25:18', 2400.00, NULL, NULL, NULL);

-- --------------------------------------------------------

--
-- Table structure for table `order_shipments`
--

CREATE TABLE `order_shipments` (
  `id` int(11) NOT NULL,
  `order_id` int(11) NOT NULL,
  `package_no` int(11) NOT NULL DEFAULT 1,
  `provider` varchar(50) NOT NULL DEFAULT 'komerce',
  `provider_order_id` varchar(100) DEFAULT NULL,
  `awb_number` varchar(100) DEFAULT NULL,
  `courier` varchar(50) DEFAULT NULL,
  `service` varchar(100) DEFAULT NULL,
  `status` varchar(50) NOT NULL DEFAULT 'pending',
  `shipping_label_url` text DEFAULT NULL,
  `estimated_cost` decimal(12,2) NOT NULL DEFAULT 0.00,
  `actual_cost` decimal(12,2) DEFAULT NULL,
  `weight` decimal(10,2) DEFAULT NULL,
  `length_cm` decimal(10,2) DEFAULT NULL,
  `width_cm` decimal(10,2) DEFAULT NULL,
  `height_cm` decimal(10,2) DEFAULT NULL,
  `is_cod` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `otp_codes`
--

CREATE TABLE `otp_codes` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `code` varchar(6) NOT NULL,
  `expires_at` datetime NOT NULL,
  `used` tinyint(4) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `otp_codes`
--

INSERT INTO `otp_codes` (`id`, `user_id`, `code`, `expires_at`, `used`, `created_at`) VALUES
(84, 51, '691315', '2026-10-31 05:41:18', 1, '2026-10-31 05:31:18'),
(85, 51, '125562', '2026-10-31 05:54:52', 1, '2026-10-31 05:44:52'),
(86, 52, '593878', '2026-10-31 06:00:21', 1, '2026-10-31 05:50:21'),
(87, 51, '185662', '2026-10-31 07:49:51', 1, '2026-10-31 07:39:51'),
(88, 51, '344205', '2026-11-01 08:59:23', 1, '2026-11-01 08:49:23'),
(89, 53, '295021', '2026-11-03 03:48:08', 1, '2026-11-03 03:38:08'),
(90, 54, '723345', '2026-11-04 14:47:26', 1, '2026-11-04 14:37:26'),
(91, 55, '522302', '2026-11-12 04:48:49', 1, '2026-11-12 04:38:49'),
(92, 54, '193481', '2026-11-14 05:46:31', 1, '2026-11-14 05:36:31'),
(93, 56, '809694', '2026-12-14 15:04:36', 1, '2026-12-14 14:54:36'),
(94, 53, '510662', '2026-12-15 17:47:01', 1, '2026-12-15 17:37:01'),
(95, 57, '586515', '2026-12-17 04:33:42', 1, '2026-12-17 04:23:42');

-- --------------------------------------------------------

--
-- Table structure for table `password_resets`
--

CREATE TABLE `password_resets` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `code` varchar(6) NOT NULL,
  `expires_at` datetime NOT NULL,
  `used` tinyint(4) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `payment_methods`
--

CREATE TABLE `payment_methods` (
  `id` int(11) NOT NULL,
  `name` varchar(100) NOT NULL,
  `type` enum('bank','qris') NOT NULL,
  `account_number` varchar(50) DEFAULT NULL,
  `account_name` varchar(100) DEFAULT NULL,
  `qr_code_image` varchar(255) DEFAULT NULL,
  `is_active` tinyint(4) DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `pricing_tiers`
--

CREATE TABLE `pricing_tiers` (
  `id` int(11) NOT NULL,
  `variant_id` int(11) NOT NULL,
  `min_qty` int(11) NOT NULL DEFAULT 1,
  `max_qty` int(11) NOT NULL DEFAULT 999999,
  `price` decimal(10,2) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `products`
--

CREATE TABLE `products` (
  `id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `category_id` int(11) DEFAULT NULL,
  `name` varchar(200) NOT NULL,
  `slug` varchar(220) NOT NULL,
  `description` longtext DEFAULT NULL,
  `price` decimal(10,2) NOT NULL DEFAULT 0.00,
  `weight` decimal(10,2) NOT NULL DEFAULT 100.00,
  `images` text DEFAULT NULL,
  `status` enum('active','inactive','pending') NOT NULL DEFAULT 'active',
  `sold_count` int(11) NOT NULL DEFAULT 0,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `length_cm` decimal(10,2) DEFAULT NULL,
  `width_cm` decimal(10,2) DEFAULT NULL,
  `height_cm` decimal(10,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `products`
--

INSERT INTO `products` (`id`, `seller_id`, `category_id`, `name`, `slug`, `description`, `price`, `weight`, `images`, `status`, `sold_count`, `created_at`, `updated_at`, `length_cm`, `width_cm`, `height_cm`) VALUES
(19, 7, NULL, 'Lakban 45 mm 500 yard', 'lakban-45-mm-500-yard', '<p>Lakban coklat dan bening melayani pembelian grosir maupun eceran untuk stok selalu ready</p>', 23000.00, 100.00, '[\"/uploads-happy-shopping/1787200335865-1000185137.jpg\"]', 'active', 0, '2026-08-20 04:31:18', '2026-08-20 04:33:01', NULL, NULL, NULL),
(20, 7, NULL, 'Smart Watch Ultra Titanium 49mm GPS', 'smart-watch-ultra-titanium-49mm-gps', '<p>Smart Watch Ultra Titanium 49mm dengan fitur GPS dan baterai tahan lama.</p>', 349000.00, 250.00, '[\"https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(21, 7, NULL, 'Bluetooth Earphone TWS ANC Noise-Cancelling', 'bluetooth-earphone-tws-anc-noise-cancelling', '<p>Earphone TWS dengan fitur peredam bising aktif (ANC) jernih.</p>', 140000.00, 150.00, '[\"https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(22, 7, NULL, 'Sepatu Sneaker Pria Sporty Breathable Black', 'sepatu-sneaker-pria-sporty-breathable-black', '<p>Sepatu sneaker kasual dan olahraga yang nyaman dan ringan.</p>', 245000.00, 700.00, '[\"https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(23, 7, NULL, 'Paket Skincare Brightening Glow 4-in-1 Official', 'paket-skincare-brightening-glow-4-in-1-official', '<p>Paket perawatan wajah lengkap untuk mencerahkan kulit secara alami.</p>', 310000.00, 300.00, '[\"https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(24, 7, NULL, 'Tas Ransel Laptop Anti Air Multifungsi USB Port', 'tas-ransel-laptop-anti-air-multifungsi-usb-port', '<p>Tas ransel kerja dan kuliah dengan bahan tahan air dan port charger.</p>', 185000.00, 500.00, '[\"https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(25, 7, NULL, 'Kopi Arabika Gayo Specialty 250g Roast Bean', 'kopi-arabika-gayo-specialty-250g-roast-bean', '<p>Biji kopi Arabika Gayo pilihan yang disangrai dengan profil medium roast.</p>', 68000.00, 250.00, '[\"https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(26, 7, NULL, 'Mechanical Keyboard RGB Wireless Backlight', 'mechanical-keyboard-rgb-wireless-backlight', '<p>Keyboard mekanikal dengan lampu RGB dan koneksi Bluetooth/Wireless.</p>', 425000.00, 800.00, '[\"https://images.unsplash.com/photo-1587829741301-dc798b83add3?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(27, 7, NULL, 'Robot Vacuum Cleaner Smart Sensor Otomatis', 'robot-vacuum-cleaner-smart-sensor-otomatis', '<p>Pembersih debu otomatis pintar dengan sensor anti-jatuh dan anti-tabrak.</p>', 520000.00, 1200.00, '[\"https://images.unsplash.com/photo-1518770660439-4636190af475?w=500&auto=format&fit=crop&q=80\"]', 'active', 0, '2026-09-14 05:12:24', '2026-09-14 05:12:24', NULL, NULL, NULL),
(28, 43, NULL, 'Alkohol cap gajah 90% 100 ml', 'alkohol-cap-gajah-90-100-ml', '<p>Membersihkan luka luar kulit sehingga tidak terhadi infeksi</p>', 295000.00, 2400.00, '[\"/uploads-happy-shopping/1789915583027-1000698473.jpg\",\"/uploads-happy-shopping/1789915600266-1000698477.jpg\"]', 'active', 0, '2026-09-20 14:46:43', '2026-09-20 14:46:43', NULL, NULL, NULL),
(30, 44, NULL, 'Seledryl', 'seledryl', '<p>Obat batuk dan flu</p>', 100000.00, 100.00, '[\"/uploads-happy-shopping/1789996952970-1000658752.jpg\"]', 'active', 0, '2026-09-21 13:22:41', '2026-09-21 13:22:41', NULL, NULL, NULL),
(31, 49, NULL, 'seledril', 'seledril', '<p>obat batuk</p>', 100000.00, 100.00, '[\"/uploads-happy-shopping/1790879527974-WhatsApp-Image-2026-10-01-at-23.26.30.jpeg\"]', 'active', 0, '2026-10-01 18:32:12', '2026-10-01 18:32:12', NULL, NULL, NULL),
(32, 52, NULL, 'alkohol cap gajah 95% 100 ml satu dus 24 botol', 'alkohol-cap-gajah-95-100-ml-satu-dus-24-botol', '<p>Membersikan luka</p>', 290000.00, 2400.00, '[\"\\/uploads-happy-shopping\\/821c12f4f9d0f8656cb4e57ee0954526.jpg\"]', 'active', 0, '2026-11-01 20:29:20', '2026-11-01 20:29:20', NULL, NULL, NULL),
(33, 52, NULL, 'Vitamin c satu box 10 strip', 'vitamin-c-satu-box-10-strip', '<p>Memperkuat imun dalam tubuh</p>', 100000.00, 100.00, '[\"\\/uploads-happy-shopping\\/186667dc8cefcd1cf7feb7149c6e3561.jpg\"]', 'active', 0, '2026-11-05 22:39:31', '2026-11-17 05:58:31', NULL, NULL, NULL),
(34, 52, NULL, 'Bodrex 2 strip', 'bodrex-2-strip', '<p>Meredakan sakit kepala</p>', 16000.00, 50.00, '[\"\\/uploads-happy-shopping\\/fa5282a92fc8157f8ceeb116ad7f540d.jpg\"]', 'active', 0, '2026-11-16 19:41:39', '2026-11-16 19:41:39', NULL, NULL, NULL),
(35, 52, NULL, 'Komix satu pak', 'komix-satu-pak', '<p>Obat batuk</p>', 60000.00, 200.00, '[\"\\/uploads-happy-shopping\\/8f0e99bd06953d1adad1c6c8caa9947f.jpg\"]', 'active', 0, '2026-11-16 19:43:29', '2026-11-17 05:58:01', NULL, NULL, NULL),
(36, 52, NULL, 'Minyak kayu putih', 'minyak-kayu-putih', '<p>Menghangatkan tubuh di gosokan</p>', 150.00, 100.00, '[\"\\/uploads-happy-shopping\\/c4b9563f03be604298d2b0e79301633c.jpg\"]', 'active', 0, '2026-11-16 19:47:56', '2026-12-16 08:38:26', NULL, NULL, NULL),
(37, 52, NULL, 'Paracatamol satu box isii 10 strip', 'paracatamol-satu-box-isii-10-strip', '<p>efektif untuk meredakan sakit kepala ringan hingga sedang, seperti sakit kepala tegang</p>', 20000.00, 100.00, '[\"\\/uploads-happy-shopping\\/e53f498947c2e9577223938c42bbe488.jpg\"]', 'active', 0, '2026-11-16 20:22:02', '2026-11-16 20:22:02', NULL, NULL, NULL),
(39, 52, NULL, 'Minyak zaitun', 'minyak-zaitun', '', 100000.00, 100.00, '[\"\\/uploads-happy-shopping\\/2c8af5a0801cb9096e9a940ec70594a4.jpg\"]', 'active', 0, '2026-11-29 22:14:00', '2026-11-29 22:17:42', 20.00, 15.00, 10.00);

-- --------------------------------------------------------

--
-- Table structure for table `product_variants`
--

CREATE TABLE `product_variants` (
  `id` int(11) NOT NULL,
  `product_id` int(11) NOT NULL,
  `sku` varchar(50) DEFAULT NULL,
  `model` varchar(100) DEFAULT NULL,
  `variant_name` varchar(100) DEFAULT NULL,
  `stock` int(11) NOT NULL DEFAULT 0,
  `price` decimal(10,2) NOT NULL DEFAULT 0.00,
  `cost_price` decimal(10,2) DEFAULT NULL,
  `image` varchar(255) DEFAULT NULL,
  `weight` decimal(10,2) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `length_cm` decimal(10,2) DEFAULT NULL,
  `width_cm` decimal(10,2) DEFAULT NULL,
  `height_cm` decimal(10,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `product_variants`
--

INSERT INTO `product_variants` (`id`, `product_id`, `sku`, `model`, `variant_name`, `stock`, `price`, `cost_price`, `image`, `weight`, `created_at`, `length_cm`, `width_cm`, `height_cm`) VALUES
(1, 1, 'HSP-SAM-0001', 'Kemasan', '1 Box (100 Tablet)', 50, 102000.00, 85000.00, 'https://img.mbizmarket.co.id/products/thumbs/800x800/2022/08/30/fe144a396ea3dcfd30e43c9f56360894.jpg', 120.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(2, 1, 'HSP-SAM-0002', 'Kemasan', '1 Strip (10 Tablet)', 120, 11000.00, 7500.00, 'https://img.mbizmarket.co.id/products/thumbs/800x800/2022/08/30/fe144a396ea3dcfd30e43c9f56360894.jpg', 15.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(3, 2, 'HSP-SEL-0003', 'Kemasan', '1 Box (120 Kaplet)', 40, 122200.00, 98000.00, 'https://images.tokopedia.net/img/jbZAUJ/2024/12/13/fda11b59-552f-466f-ad1a-fb7d745b49bb.png', 130.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(4, 2, 'HSP-SEL-0004', 'Kemasan', '1 Strip (10 Kaplet)', 100, 10500.00, 8200.00, 'https://images.tokopedia.net/img/jbZAUJ/2024/12/13/fda11b59-552f-466f-ad1a-fb7d745b49bb.png', 12.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(5, 3, 'HSP-OBH-0005', 'Kemasan', 'Botol 100ml', 80, 18500.00, 12000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/77305583/77305583_c4a7238b-7462-4163-92b7-6f662da73fca.png', 100.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(6, 3, 'HSP-OBH-0006', 'Kemasan', 'Botol 60ml', 60, 12000.00, 8000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/77305583/77305583_c4a7238b-7462-4163-92b7-6f662da73fca.png', 70.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(7, 4, 'HSP-WOO-0007', 'Rasa', 'Peppermint 15 Lozenges', 90, 22000.00, 15000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/16c215e6-2017-4dfc-9b25-403508b01343.png', 80.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(8, 4, 'HSP-WOO-0008', 'Rasa', 'Honey Lemon 15 Lozenges', 75, 22000.00, 15000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/adb2b41e-68d2-4faf-b814-4b261e7c1405.png', 80.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(9, 5, 'HSP-PAN-0009', 'Kemasan', 'Strip 10 Tablet', 200, 15000.00, 10000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/af25f92f-403c-4705-9849-d3faeb628ed8.png', 50.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(10, 5, 'HSP-PAN-0010', 'Kemasan', 'Box 25 Tablet', 80, 32000.00, 22000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/af25f92f-403c-4705-9849-d3faeb628ed8.png', 80.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(11, 6, 'HSP-BOD-0011', 'Kemasan', 'Strip 4 Tablet', 250, 8000.00, 5000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2017/4/27/707/707_8cd32fca-31c5-47a5-b8d2-ba5a77bb5910.jpg', 20.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(12, 6, 'HSP-BOD-0012', 'Kemasan', 'Box 25 Tablet', 100, 35000.00, 25000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2017/4/27/707/707_8cd32fca-31c5-47a5-b8d2-ba5a77bb5910.jpg', 40.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(13, 7, 'HSP-MIX-0013', 'Kemasan', 'Strip 4 Kaplet', 150, 12000.00, 8000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/16/77305583/77305583_05a9e001-e041-49cc-b7ce-c5cebd79d308.png', 20.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(14, 7, 'HSP-MIX-0014', 'Kemasan', 'Box 25 Kaplet', 60, 55000.00, 40000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/16/77305583/77305583_05a9e001-e041-49cc-b7ce-c5cebd79d308.png', 60.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(15, 8, 'HSP-OSK-0015', 'Kemasan', 'Strip 4 Tablet', 180, 6000.00, 4000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/77305583/77305583_aeea9ace-0604-4051-beab-c1ed5ef070dd.png', 20.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(16, 8, 'HSP-OSK-0016', 'Kemasan', 'Box 25 Tablet', 70, 28000.00, 20000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/77305583/77305583_aeea9ace-0604-4051-beab-c1ed5ef070dd.png', 40.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(17, 9, 'HSP-PRO-0017', 'Kemasan', 'Strip 10 Tablet', 160, 14000.00, 9500.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/77305583/77305583_5acc68fd-38d6-4d7f-a4e4-b29737d5f59c.png', 30.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(18, 9, 'HSP-PRO-0018', 'Kemasan', 'Botol 60 Tablet', 55, 65000.00, 48000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/77305583/77305583_5acc68fd-38d6-4d7f-a4e4-b29737d5f59c.png', 90.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(19, 10, 'HSP-POL-0019', 'Kemasan', 'Strip 10 Tablet', 85, 28000.00, 19000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/82120085/82120085_5761ad57-1669-42a8-8cec-a89057709131.png', 30.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(20, 10, 'HSP-POL-0020', 'Kemasan', 'Botol 30 Tablet', 40, 72000.00, 55000.00, 'https://images.tokopedia.net/img/cache/700/attachment/2020/3/18/82120085/82120085_5761ad57-1669-42a8-8cec-a89057709131.png', 80.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(21, 11, 'HSP-VIT-0021', 'Kemasan', 'Botol 50 Tablet', 65, 35000.00, 25000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/1cd9656f-3a5d-4ac5-992c-1d0ee9bc7929.png', 100.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(22, 11, 'HSP-VIT-0022', 'Kemasan', 'Botol 100 Tablet', 35, 62000.00, 45000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/1cd9656f-3a5d-4ac5-992c-1d0ee9bc7929.png', 150.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(23, 12, 'HSP-KOM-0023', 'Kemasan', 'Botol 100ml', 95, 16000.00, 11000.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/303e697b-5e60-4367-bfb2-31be809fb710.png', 200.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(24, 12, 'HSP-KOM-0024', 'Kemasan', 'Botol 60ml', 70, 11000.00, 7500.00, 'https://images.tokopedia.net/img/cache/700/WgKiGm/2021/6/23/303e697b-5e60-4367-bfb2-31be809fb710.png', 130.00, '2026-06-25 04:19:06', NULL, NULL, NULL),
(25, 13, 'HSP-013-0025', '', '', 0, 50000.00, NULL, NULL, 100.00, '2026-06-28 16:15:04', NULL, NULL, NULL),
(27, 15, 'HSP-015-0027', 'logo', '', 10, 90000.00, NULL, NULL, 100.00, '2026-07-28 01:31:58', NULL, NULL, NULL),
(28, 16, 'HSP-016-0028', 'Suplemen', '', 100, 100000.00, NULL, NULL, 100.00, '2026-07-28 14:51:02', NULL, NULL, NULL),
(29, 17, 'HSP-017-0029', '', '', 100, 95000.00, NULL, NULL, 100.00, '2026-08-07 03:37:19', NULL, NULL, NULL),
(30, 18, 'HSP-018-0030', '', '', 100, 300000.00, NULL, NULL, 2400.00, '2026-08-07 03:40:29', NULL, NULL, NULL),
(31, 19, 'HSP-019-0031', 'Lakban coklat dan bening', '', 100, 23000.00, NULL, '/uploads-happy-shopping/1787200276012-1000185137.jpg', 100.00, '2026-08-20 04:31:18', NULL, NULL, NULL),
(32, 28, 'HSP-028-0032', '', '', 0, 295000.00, NULL, NULL, 2400.00, '2026-09-20 14:46:43', NULL, NULL, NULL),
(33, 29, 'HSP-029-0033', '', '', 0, 295000.00, NULL, NULL, 2400.00, '2026-09-20 16:00:19', NULL, NULL, NULL),
(34, 30, 'HSP-030-0034', '', '', 100, 100000.00, NULL, NULL, 100.00, '2026-09-21 13:22:41', NULL, NULL, NULL),
(35, 31, 'HSP-031-0035', '', '', 0, 100000.00, NULL, NULL, 100.00, '2026-10-01 18:32:12', NULL, NULL, NULL),
(36, 32, 'HSP-032-0036', 'alkohol cap gajah', '', 97, 290000.00, NULL, NULL, 2400.00, '2026-11-01 13:29:20', NULL, NULL, NULL),
(37, 33, 'HSP-033-0037', 'Vitamin c', 'Putih', 99, 100000.00, NULL, '/uploads-happy-shopping/f0e033f0ae0b7e00c57be8916546d22e.jpg', 100.00, '2026-11-05 15:39:31', NULL, NULL, NULL),
(38, 34, 'HSP-034-0038', 'Obat', '', 100, 16000.00, NULL, NULL, 50.00, '2026-11-16 12:41:39', NULL, NULL, NULL),
(39, 35, 'HSP-035-0039', 'Komik', 'Biru', 149, 60000.00, NULL, NULL, 200.00, '2026-11-16 12:43:29', NULL, NULL, NULL),
(40, 36, 'HSP-036-0040', '', '', 98, 15000.00, NULL, NULL, 100.00, '2026-11-16 12:47:56', NULL, NULL, NULL),
(41, 37, 'HSP-037-0041', '', '', 193, 20000.00, NULL, NULL, 100.00, '2026-11-16 13:22:02', NULL, NULL, NULL),
(44, 38, 'HSP-038-0044', '', '', 0, 10000.00, NULL, NULL, 100.00, '2026-11-27 16:08:36', NULL, NULL, NULL),
(45, 39, 'HSP-039-0045', '', '', 100, 100000.00, NULL, '/uploads-happy-shopping/6c5bd3d01c65228031cb6d17c26ac477.jpg', 100.00, '2026-11-29 15:14:00', NULL, NULL, NULL),
(46, 42, 'HSP-042-0046', '', '', 0, 100.00, NULL, NULL, 100.00, '2026-12-15 21:10:28', NULL, NULL, NULL),
(47, 43, 'HSP-043-0047', '', '', 0, 100.00, NULL, NULL, 100.00, '2026-12-15 22:39:13', NULL, NULL, NULL);

-- --------------------------------------------------------

--
-- Table structure for table `seller_bank_accounts`
--

CREATE TABLE `seller_bank_accounts` (
  `id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `bank_name` varchar(100) NOT NULL,
  `account_number` text NOT NULL,
  `account_holder` varchar(150) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------

--
-- Table structure for table `seller_finance_ledger`
--

CREATE TABLE `seller_finance_ledger` (
  `id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `order_id` int(11) DEFAULT NULL,
  `transaction_type` varchar(50) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `balance_before` decimal(15,2) NOT NULL,
  `balance_after` decimal(15,2) NOT NULL,
  `reference_code` varchar(100) DEFAULT NULL,
  `idempotency_key` varchar(150) NOT NULL,
  `description` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `seller_withdrawals`
--

CREATE TABLE `seller_withdrawals` (
  `id` int(11) NOT NULL,
  `seller_id` int(11) NOT NULL,
  `local_date` date NOT NULL,
  `store_timezone` varchar(50) NOT NULL,
  `amount` decimal(15,2) NOT NULL,
  `bank_name` varchar(100) NOT NULL,
  `account_number` text NOT NULL,
  `account_holder` varchar(150) NOT NULL,
  `status` enum('pending','approved','rejected','paid') NOT NULL DEFAULT 'pending',
  `admin_note` text DEFAULT NULL,
  `transaction_number` varchar(100) DEFAULT NULL,
  `transfer_proof` varchar(255) DEFAULT NULL,
  `reviewed_by` int(11) DEFAULT NULL,
  `reviewed_at` datetime DEFAULT NULL,
  `paid_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `settings`
--

CREATE TABLE `settings` (
  `key` varchar(50) NOT NULL,
  `value` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `settings`
--

INSERT INTO `settings` (`key`, `value`, `created_at`, `updated_at`) VALUES
('cod_hold_hours', '48', '2026-11-02 07:08:43', '2026-11-02 07:08:43'),
('contact_email', 'hshopping625@gmail.com', '2026-06-25 04:18:41', '2026-06-29 12:53:23'),
('contact_phone', '087895363661', '2026-06-25 04:18:41', '2026-07-28 01:42:23'),
('marketplace_commission_rate', '5', '2026-11-02 07:08:43', '2026-11-02 07:08:43'),
('shipping_origin', '5242', '2026-06-25 04:18:41', '2026-06-25 04:18:41'),
('shipping_vat_rate', '11', '2026-11-02 07:08:43', '2026-11-02 07:08:43'),
('site_name', 'Happy Shopping', '2026-06-25 04:18:41', '2026-06-25 04:18:41'),
('site_tagline', 'Marketplace Multi Seller Terpercaya', '2026-06-25 04:18:41', '2026-06-25 04:18:41');

-- --------------------------------------------------------

--
-- Table structure for table `shipment_api_logs`
--

CREATE TABLE `shipment_api_logs` (
  `id` int(11) NOT NULL,
  `order_id` int(11) DEFAULT NULL,
  `shipment_id` int(11) DEFAULT NULL,
  `action` varchar(100) NOT NULL,
  `request_payload` longtext DEFAULT NULL,
  `response_payload` longtext DEFAULT NULL,
  `http_status` smallint(6) DEFAULT NULL,
  `success` tinyint(1) NOT NULL DEFAULT 0,
  `error_message` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `shipment_tracking_events`
--

CREATE TABLE `shipment_tracking_events` (
  `id` int(11) NOT NULL,
  `shipment_id` int(11) NOT NULL,
  `status` varchar(50) DEFAULT NULL,
  `description` text DEFAULT NULL,
  `location` varchar(255) DEFAULT NULL,
  `event_time` datetime DEFAULT NULL,
  `raw_payload` longtext DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- --------------------------------------------------------

--
-- Table structure for table `stock_logs`
--

CREATE TABLE `stock_logs` (
  `id` int(11) NOT NULL,
  `variant_id` int(11) NOT NULL,
  `type` enum('in','out','adjustment') NOT NULL,
  `quantity` int(11) NOT NULL,
  `reference` varchar(150) DEFAULT NULL,
  `log_date` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `stock_logs`
--

INSERT INTO `stock_logs` (`id`, `variant_id`, `type`, `quantity`, `reference`, `log_date`, `created_at`) VALUES
(1, 1, 'in', 50, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(2, 2, 'in', 120, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(3, 3, 'in', 40, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(4, 4, 'in', 100, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(5, 5, 'in', 80, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(6, 6, 'in', 60, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(7, 7, 'in', 90, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(8, 8, 'in', 75, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(9, 9, 'in', 200, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(10, 10, 'in', 80, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(11, 11, 'in', 250, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(12, 12, 'in', 100, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(13, 13, 'in', 150, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(14, 14, 'in', 60, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(15, 15, 'in', 180, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(16, 16, 'in', 70, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(17, 17, 'in', 160, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(18, 18, 'in', 55, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(19, 19, 'in', 85, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(20, 20, 'in', 40, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(21, 21, 'in', 65, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(22, 22, 'in', 35, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(23, 23, 'in', 95, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(24, 24, 'in', 70, 'Seeder Initial Stock', '2026-06-25 11:19:06', '2026-06-25 04:19:06'),
(36, 27, 'in', 10, 'Initial Stock', '2026-07-28 08:31:58', '2026-07-28 01:31:58'),
(38, 28, 'in', 100, 'Initial Stock', '2026-07-28 21:51:02', '2026-07-28 14:51:02'),
(39, 29, 'in', 100, 'Initial Stock', '2026-08-07 10:37:19', '2026-08-07 03:37:19'),
(40, 30, 'in', 100, 'Initial Stock', '2026-08-07 10:40:29', '2026-08-07 03:40:29'),
(41, 31, 'in', 100, 'Initial Stock', '2026-08-20 11:31:18', '2026-08-20 04:31:18'),
(43, 36, 'in', 100, 'Initial Stock', '2026-11-01 20:29:20', '2026-11-01 13:29:20'),
(44, 37, 'in', 100, 'Initial Stock', '2026-11-05 22:39:31', '2026-11-05 15:39:31'),
(46, 37, 'out', 1, 'Order HS-20261110-2174', '2026-11-10 22:16:18', '2026-11-10 15:16:18'),
(48, 36, 'out', 1, 'Order HS-20261113-7942', '2026-11-13 07:53:42', '2026-11-13 00:53:42'),
(50, 37, 'out', 1, 'Order HS-20261113-3839', '2026-11-13 09:33:27', '2026-11-13 02:33:27'),
(51, 36, 'out', 1, 'Order HS-20261113-7831', '2026-11-13 22:01:45', '2026-11-13 15:01:45'),
(52, 37, 'out', 1, 'Order HS-20261114-9675', '2026-11-14 07:11:53', '2026-11-14 00:11:53'),
(53, 38, 'in', 100, 'Initial Stock', '2026-11-16 19:41:39', '2026-11-16 12:41:39'),
(54, 39, 'in', 150, 'Initial Stock', '2026-11-16 19:43:29', '2026-11-16 12:43:29'),
(55, 40, 'in', 100, 'Initial Stock', '2026-11-16 19:47:56', '2026-11-16 12:47:56'),
(56, 41, 'in', 200, 'Initial Stock', '2026-11-16 20:22:02', '2026-11-16 13:22:02'),
(58, 39, 'out', 2, 'Order HS-20261117-4970', '2026-11-17 00:24:00', '2026-11-16 17:24:00'),
(60, 41, 'out', 1, 'Order HS-20261120-2324', '2026-11-20 11:17:11', '2026-11-20 04:17:11'),
(61, 36, 'out', 1, 'Order HS-20261121-5447', '2026-11-21 23:55:16', '2026-11-21 16:55:16'),
(62, 37, 'out', 1, 'Order HS-20261122-1959', '2026-11-22 19:42:28', '2026-11-22 12:42:28'),
(64, 40, 'out', 1, 'Order HS-20261124-5495', '2026-11-24 20:32:26', '2026-11-24 13:32:26'),
(66, 41, 'out', 1, 'Order HS-20261128-7823', '2026-11-28 09:20:49', '2026-11-28 02:20:49'),
(68, 36, 'out', 1, 'Order HS-20261128-9729', '2026-11-28 10:53:45', '2026-11-28 03:53:45'),
(69, 45, 'in', 100, 'Initial Stock', '2026-11-29 22:14:00', '2026-11-29 15:14:00'),
(70, 41, 'out', 3, 'Order HS-20261214-9095', '2026-12-14 21:57:59', '2026-12-14 14:57:59'),
(74, 41, 'out', 1, 'Order HS-20261216-4409', '2026-12-16 01:44:29', '2026-12-15 18:44:29'),
(76, 40, 'out', 1, 'Order HS-20261216-1171', '2026-12-16 08:40:42', '2026-12-16 01:40:42'),
(78, 41, 'out', 1, 'Order HS-20261216-3534', '2026-12-16 08:47:40', '2026-12-16 01:47:40'),
(79, 40, 'out', 1, 'Order HS-20261216-2894', '2026-12-16 21:56:27', '2026-12-16 14:56:27'),
(80, 39, 'out', 1, 'Order HS-20261216-6594', '2026-12-16 22:20:33', '2026-12-16 15:20:33'),
(81, 41, 'out', 1, 'Order HS-20261216-7470', '2026-12-16 22:56:58', '2026-12-16 15:56:58'),
(82, 36, 'out', 1, 'Order HS-20261217-1008', '2026-12-17 11:25:18', '2026-12-17 04:25:18');

-- --------------------------------------------------------

--
-- Table structure for table `store_applications`
--

CREATE TABLE `store_applications` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `store_name` varchar(150) NOT NULL,
  `phone` varchar(20) NOT NULL,
  `pickup_address` text NOT NULL,
  `store_origin_id` varchar(20) DEFAULT NULL,
  `store_origin_label` varchar(255) DEFAULT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `admin_note` text DEFAULT NULL,
  `reviewed_by` int(11) DEFAULT NULL,
  `reviewed_at` timestamp NULL DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `store_applications`
--

INSERT INTO `store_applications` (`id`, `user_id`, `store_name`, `phone`, `pickup_address`, `store_origin_id`, `store_origin_label`, `status`, `admin_note`, `reviewed_by`, `reviewed_at`, `created_at`, `updated_at`) VALUES
(1, 52, 'Toko obat 3S', '087895363661', 'Jl.tembus perumnas komplek raga buana blok b no 8 Rt 44 rw 003 kec.alalak utara kota banjarmasin kalimantan selatan', NULL, NULL, 'approved', '', 51, '2026-11-01 15:59:33', '2026-11-01 15:59:09', '2026-11-01 15:59:33'),
(2, 54, 'Amazing Shop', '085695471092', 'Banjarmasin', '3341', 'SEMANGAT DALAM, ALALAK, BARITO KUALA, KALIMANTAN SELATAN, 70582', 'approved', '', 51, '2026-11-14 12:44:04', '2026-11-14 12:40:17', '2026-11-14 12:44:04');

-- --------------------------------------------------------

--
-- Table structure for table `topup_requests`
--

CREATE TABLE `topup_requests` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `amount` decimal(12,2) NOT NULL,
  `proof_image` varchar(255) DEFAULT NULL,
  `status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `admin_note` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `topup_requests`
--

INSERT INTO `topup_requests` (`id`, `user_id`, `amount`, `proof_image`, `status`, `admin_note`, `created_at`, `updated_at`) VALUES
(1, 52, 10000.00, NULL, 'approved', NULL, '2026-11-07 20:03:53', '2026-11-07 20:07:31'),
(2, 53, 100000.00, NULL, 'approved', NULL, '2026-12-16 21:45:53', '2026-12-16 21:47:05');

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `id` int(11) NOT NULL,
  `username` varchar(50) NOT NULL,
  `password` varchar(255) NOT NULL,
  `name` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `phone` varchar(20) DEFAULT NULL,
  `role` enum('admin','seller','pembeli') NOT NULL DEFAULT 'pembeli',
  `balance` decimal(12,2) NOT NULL DEFAULT 0.00,
  `store_name` varchar(150) DEFAULT NULL,
  `store_description` text DEFAULT NULL,
  `store_address` text DEFAULT NULL,
  `store_origin_id` varchar(20) DEFAULT NULL,
  `store_origin_label` varchar(255) DEFAULT NULL,
  `avatar` varchar(255) DEFAULT NULL,
  `is_active` tinyint(4) NOT NULL DEFAULT 1,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `email_verified` tinyint(4) NOT NULL DEFAULT 1,
  `updated_at` timestamp NULL DEFAULT NULL,
  `store_province_id` varchar(20) DEFAULT NULL,
  `store_province_name` varchar(100) DEFAULT NULL,
  `store_city_id` varchar(20) DEFAULT NULL,
  `store_city_name` varchar(100) DEFAULT NULL,
  `store_district_id` varchar(20) DEFAULT NULL,
  `store_district_name` varchar(100) DEFAULT NULL,
  `store_subdistrict_id` varchar(20) DEFAULT NULL,
  `store_subdistrict_name` varchar(100) DEFAULT NULL,
  `store_postal_code` varchar(10) DEFAULT NULL,
  `seller_pin_hash` varchar(255) DEFAULT NULL,
  `seller_pin_failed_attempts` tinyint(3) UNSIGNED NOT NULL DEFAULT 0,
  `seller_pin_locked_until` datetime DEFAULT NULL,
  `seller_pin_updated_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`id`, `username`, `password`, `name`, `email`, `phone`, `role`, `balance`, `store_name`, `store_description`, `store_address`, `store_origin_id`, `store_origin_label`, `avatar`, `is_active`, `created_at`, `email_verified`, `updated_at`, `store_province_id`, `store_province_name`, `store_city_id`, `store_city_name`, `store_district_id`, `store_district_name`, `store_subdistrict_id`, `store_subdistrict_name`, `store_postal_code`, `seller_pin_hash`, `seller_pin_failed_attempts`, `seller_pin_locked_until`, `seller_pin_updated_at`) VALUES
(51, 'Tata', '$2y$10$n.XZO.NldtAqt7vHcos3h.6qn0Qi7zfY9WkOs8FpOR7OaZAiQhssS', 'Tata', 'happyshopping1410@gmail.com', '085350534555', 'admin', 0.00, NULL, NULL, NULL, NULL, NULL, NULL, 1, '2026-10-15 05:24:54', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL),
(52, 'bil', '$2y$10$JarZ1krYtXyKps5Zdl5CT.2FJWbnnYRqosldQKUJl6eJMK2S.SAyu', 'abil', 'tatasutrisno78@gmail.com', '087895363661', 'seller', 10000.00, 'Toko obat 3S', 'Kepuasan anda adalah tanggung jawab kami', 'Jl.tembus perumnas komplek raga buana blok b no 8 Rt 44 rw 003 kec.alalak utara kota banjarmasin kalimantan selatan', '2373', '-, BANJARMASIN, BANJARMASIN, KALIMANTAN SELATAN, 70123', NULL, 1, '2026-10-31 05:50:21', 1, '2026-11-01 15:59:33', '', 'kalsel', '', 'banjarmasin', '', 'alalak utara', '', 'sungai miai', '70123', NULL, 0, NULL, NULL),
(53, 'dilan', '$2y$10$XKTcdbe5wr.uyWB0QaCl6OUeMTsmFhKcgODGjlgCvTQmOtv339BTO', 'Dilan', 'tataprabubalangan@gmail.com', '081990303299', 'pembeli', 27900.00, NULL, NULL, NULL, NULL, NULL, NULL, 1, '2026-11-03 03:38:08', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL),
(54, 'hcandra292', '$2y$10$VqXXJ9XpBO7KURY47OZQtuKdwaDX9ew4AWOZRRpaN0eq1aw3jF/my', 'Candra ', 'hcandra292@gmail.com', '085695471092', 'seller', 0.00, 'Amazing Shop', NULL, 'Banjarmasin', '3341', 'SEMANGAT DALAM, ALALAK, BARITO KUALA, KALIMANTAN SELATAN, 70582', NULL, 1, '2026-11-04 14:37:26', 1, '2026-11-14 12:44:04', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL),
(55, 'demotes', '$2y$10$P8lnhYQzC72I6vaxc6evYOW5sdI2JJJMdGGdjxBdlJKVBAkXAb4RW', 'demotes tes', 'demotes05@gmail.com', '081973613029', 'pembeli', 0.00, NULL, NULL, NULL, NULL, NULL, NULL, 1, '2026-11-12 04:38:49', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL),
(56, 'Datasakti', '$2y$10$tuqPtuCX42wl9jiJCdzABuQDz7a7rLz8OHAqmiP6Xi9r5QHwvLbC6', 'Adi Candra', 'datasakti2016@gmail.com', '08134072129', 'pembeli', 0.00, NULL, NULL, NULL, NULL, NULL, NULL, 1, '2026-12-14 14:54:36', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL),
(57, 'divan', '$2y$10$ZUjdrw7nfGFJLOq3XT5CuejyG6MAbozaskfe621YP2U6yd7MG3YtK', 'divan', 'idsatria12@gmail.com', '081226594919', 'pembeli', 0.00, NULL, NULL, NULL, NULL, NULL, NULL, 1, '2026-12-17 04:23:42', 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL);

-- --------------------------------------------------------

--
-- Table structure for table `user_addresses`
--

CREATE TABLE `user_addresses` (
  `id` int(11) NOT NULL,
  `user_id` int(11) NOT NULL,
  `label` varchar(50) DEFAULT 'Rumah',
  `recipient_name` varchar(100) NOT NULL,
  `recipient_phone` varchar(20) NOT NULL,
  `address` text NOT NULL,
  `province_id` varchar(20) DEFAULT NULL,
  `province_name` varchar(100) DEFAULT NULL,
  `city_id` varchar(20) DEFAULT NULL,
  `city_name` varchar(100) DEFAULT NULL,
  `district_id` varchar(20) DEFAULT NULL,
  `district_name` varchar(100) DEFAULT NULL,
  `subdistrict_id` varchar(20) DEFAULT NULL,
  `subdistrict_name` varchar(100) DEFAULT NULL,
  `postal_code` varchar(10) DEFAULT NULL,
  `destination_id` varchar(50) DEFAULT NULL,
  `destination_label` varchar(255) DEFAULT NULL,
  `is_default` tinyint(1) NOT NULL DEFAULT 0,
  `created_at` timestamp NULL DEFAULT current_timestamp(),
  `updated_at` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

--
-- Dumping data for table `user_addresses`
--

INSERT INTO `user_addresses` (`id`, `user_id`, `label`, `recipient_name`, `recipient_phone`, `address`, `province_id`, `province_name`, `city_id`, `city_name`, `district_id`, `district_name`, `subdistrict_id`, `subdistrict_name`, `postal_code`, `destination_id`, `destination_label`, `is_default`, `created_at`, `updated_at`) VALUES
(1, 53, 'Rumah', 'Dilan', '085350534555', 'Halong kabupaten balangan', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, '4575', 'HALONG, HALONG, BALANGAN, KALIMANTAN SELATAN, 71666', 1, '2026-11-13 07:53:42', '2026-11-13 07:53:42');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `admin_wallet_accounts`
--
ALTER TABLE `admin_wallet_accounts`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_admin_wallet_category` (`category`);

--
-- Indexes for table `admin_wallet_ledger`
--
ALTER TABLE `admin_wallet_ledger`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_admin_wallet_idempotency` (`idempotency_key`),
  ADD KEY `idx_admin_wallet_category_date` (`category`,`created_at`),
  ADD KEY `idx_admin_wallet_reference` (`reference_type`,`reference_id`);

--
-- Indexes for table `balance_transactions`
--
ALTER TABLE `balance_transactions`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_user` (`user_id`),
  ADD KEY `idx_created` (`created_at`);

--
-- Indexes for table `banners`
--
ALTER TABLE `banners`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `categories`
--
ALTER TABLE `categories`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `chat_conversations`
--
ALTER TABLE `chat_conversations`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_buyer` (`buyer_id`),
  ADD KEY `idx_seller` (`seller_id`);

--
-- Indexes for table `chat_messages`
--
ALTER TABLE `chat_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `conversation_id` (`conversation_id`),
  ADD KEY `sender_id` (`sender_id`);

--
-- Indexes for table `checkout_payments`
--
ALTER TABLE `checkout_payments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_payment_number` (`payment_number`),
  ADD UNIQUE KEY `uq_provider_transaction` (`provider_transaction_id`),
  ADD KEY `idx_buyer_id` (`buyer_id`),
  ADD KEY `idx_payment_status` (`status`);

--
-- Indexes for table `doku_webhook_events`
--
ALTER TABLE `doku_webhook_events`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_doku_request` (`provider`,`request_id`),
  ADD KEY `idx_doku_status_received` (`status`,`received_at`);

--
-- Indexes for table `knex_migrations`
--
ALTER TABLE `knex_migrations`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `knex_migrations_lock`
--
ALTER TABLE `knex_migrations_lock`
  ADD PRIMARY KEY (`index`);

--
-- Indexes for table `orders`
--
ALTER TABLE `orders`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `order_number` (`order_number`),
  ADD KEY `buyer_id` (`buyer_id`),
  ADD KEY `seller_id` (`seller_id`),
  ADD KEY `idx_checkout_payment_id` (`checkout_payment_id`);

--
-- Indexes for table `order_disputes`
--
ALTER TABLE `order_disputes`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_order_dispute` (`order_id`),
  ADD KEY `idx_dispute_seller` (`seller_id`),
  ADD KEY `idx_dispute_status` (`status`);

--
-- Indexes for table `order_finances`
--
ALTER TABLE `order_finances`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_order_finances_order` (`order_id`),
  ADD KEY `idx_order_finances_seller` (`seller_id`),
  ADD KEY `idx_order_finances_status` (`status`);

--
-- Indexes for table `order_items`
--
ALTER TABLE `order_items`
  ADD PRIMARY KEY (`id`),
  ADD KEY `order_id` (`order_id`),
  ADD KEY `product_id` (`product_id`),
  ADD KEY `variant_id` (`variant_id`);

--
-- Indexes for table `order_shipments`
--
ALTER TABLE `order_shipments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_order_package` (`order_id`,`package_no`),
  ADD KEY `idx_shipment_awb` (`awb_number`),
  ADD KEY `idx_shipment_status` (`status`),
  ADD KEY `idx_shipment_provider_order` (`provider_order_id`);

--
-- Indexes for table `otp_codes`
--
ALTER TABLE `otp_codes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `password_resets`
--
ALTER TABLE `password_resets`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `payment_methods`
--
ALTER TABLE `payment_methods`
  ADD PRIMARY KEY (`id`);

--
-- Indexes for table `pricing_tiers`
--
ALTER TABLE `pricing_tiers`
  ADD PRIMARY KEY (`id`),
  ADD KEY `variant_id` (`variant_id`);

--
-- Indexes for table `products`
--
ALTER TABLE `products`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_seller_slug` (`seller_id`,`slug`),
  ADD KEY `category_id` (`category_id`);

--
-- Indexes for table `product_variants`
--
ALTER TABLE `product_variants`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `unique_product_variant` (`product_id`,`model`,`variant_name`);

--
-- Indexes for table `seller_bank_accounts`
--
ALTER TABLE `seller_bank_accounts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_seller_bank_accounts_seller` (`seller_id`),
  ADD KEY `idx_seller_bank_accounts_active` (`seller_id`,`is_active`);

--
-- Indexes for table `seller_finance_ledger`
--
ALTER TABLE `seller_finance_ledger`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_ledger_idempotency` (`idempotency_key`),
  ADD KEY `idx_ledger_seller` (`seller_id`),
  ADD KEY `idx_ledger_order` (`order_id`),
  ADD KEY `idx_ledger_created` (`created_at`);

--
-- Indexes for table `seller_withdrawals`
--
ALTER TABLE `seller_withdrawals`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `uq_seller_withdrawal_daily` (`seller_id`,`local_date`),
  ADD KEY `idx_withdrawal_status` (`status`),
  ADD KEY `idx_withdrawal_created` (`created_at`);

--
-- Indexes for table `settings`
--
ALTER TABLE `settings`
  ADD PRIMARY KEY (`key`);

--
-- Indexes for table `shipment_api_logs`
--
ALTER TABLE `shipment_api_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_api_log_order` (`order_id`),
  ADD KEY `idx_api_log_shipment` (`shipment_id`);

--
-- Indexes for table `shipment_tracking_events`
--
ALTER TABLE `shipment_tracking_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_tracking_shipment` (`shipment_id`);

--
-- Indexes for table `stock_logs`
--
ALTER TABLE `stock_logs`
  ADD PRIMARY KEY (`id`),
  ADD KEY `variant_id` (`variant_id`);

--
-- Indexes for table `store_applications`
--
ALTER TABLE `store_applications`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_store_applications_user` (`user_id`),
  ADD KEY `idx_store_applications_status` (`status`),
  ADD KEY `idx_store_applications_reviewer` (`reviewed_by`);

--
-- Indexes for table `topup_requests`
--
ALTER TABLE `topup_requests`
  ADD PRIMARY KEY (`id`),
  ADD KEY `user_id` (`user_id`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `username` (`username`);

--
-- Indexes for table `user_addresses`
--
ALTER TABLE `user_addresses`
  ADD PRIMARY KEY (`id`),
  ADD KEY `idx_user_addresses_user` (`user_id`),
  ADD KEY `idx_user_addresses_default` (`user_id`,`is_default`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `admin_wallet_accounts`
--
ALTER TABLE `admin_wallet_accounts`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=11;

--
-- AUTO_INCREMENT for table `admin_wallet_ledger`
--
ALTER TABLE `admin_wallet_ledger`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `balance_transactions`
--
ALTER TABLE `balance_transactions`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=8;

--
-- AUTO_INCREMENT for table `banners`
--
ALTER TABLE `banners`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `categories`
--
ALTER TABLE `categories`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=15;

--
-- AUTO_INCREMENT for table `chat_conversations`
--
ALTER TABLE `chat_conversations`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `chat_messages`
--
ALTER TABLE `chat_messages`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=21;

--
-- AUTO_INCREMENT for table `checkout_payments`
--
ALTER TABLE `checkout_payments`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `doku_webhook_events`
--
ALTER TABLE `doku_webhook_events`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `knex_migrations`
--
ALTER TABLE `knex_migrations`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `knex_migrations_lock`
--
ALTER TABLE `knex_migrations_lock`
  MODIFY `index` int(10) UNSIGNED NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `orders`
--
ALTER TABLE `orders`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=52;

--
-- AUTO_INCREMENT for table `order_disputes`
--
ALTER TABLE `order_disputes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `order_finances`
--
ALTER TABLE `order_finances`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=35;

--
-- AUTO_INCREMENT for table `order_items`
--
ALTER TABLE `order_items`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=41;

--
-- AUTO_INCREMENT for table `order_shipments`
--
ALTER TABLE `order_shipments`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `otp_codes`
--
ALTER TABLE `otp_codes`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=96;

--
-- AUTO_INCREMENT for table `password_resets`
--
ALTER TABLE `password_resets`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=6;

--
-- AUTO_INCREMENT for table `payment_methods`
--
ALTER TABLE `payment_methods`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `pricing_tiers`
--
ALTER TABLE `pricing_tiers`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `products`
--
ALTER TABLE `products`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=44;

--
-- AUTO_INCREMENT for table `product_variants`
--
ALTER TABLE `product_variants`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=48;

--
-- AUTO_INCREMENT for table `seller_bank_accounts`
--
ALTER TABLE `seller_bank_accounts`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `seller_finance_ledger`
--
ALTER TABLE `seller_finance_ledger`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `seller_withdrawals`
--
ALTER TABLE `seller_withdrawals`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `shipment_api_logs`
--
ALTER TABLE `shipment_api_logs`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `shipment_tracking_events`
--
ALTER TABLE `shipment_tracking_events`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT;

--
-- AUTO_INCREMENT for table `stock_logs`
--
ALTER TABLE `stock_logs`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=84;

--
-- AUTO_INCREMENT for table `store_applications`
--
ALTER TABLE `store_applications`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `topup_requests`
--
ALTER TABLE `topup_requests`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=3;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=58;

--
-- AUTO_INCREMENT for table `user_addresses`
--
ALTER TABLE `user_addresses`
  MODIFY `id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `admin_wallet_ledger`
--
ALTER TABLE `admin_wallet_ledger`
  ADD CONSTRAINT `fk_admin_wallet_ledger_category` FOREIGN KEY (`category`) REFERENCES `admin_wallet_accounts` (`category`) ON UPDATE CASCADE;

--
-- Constraints for table `password_resets`
--
ALTER TABLE `password_resets`
  ADD CONSTRAINT `password_resets_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;

--
-- Constraints for table `store_applications`
--
ALTER TABLE `store_applications`
  ADD CONSTRAINT `fk_store_applications_reviewer` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_store_applications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
