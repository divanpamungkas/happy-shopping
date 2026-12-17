-- Seeder Data Dummy Produk (Non-Destruktif & Idempotent)
INSERT INTO `categories` (`name`, `slug`, `icon`, `is_active`) VALUES
('Kesehatan & Obat', 'kesehatan-obat', 'HeartPulse', 1),
('Vitamin & Suplemen', 'vitamin-suplemen', 'Pill', 1),
('Obat Batuk & Flu', 'obat-batuk-flu', 'Thermometer', 1),
('Alat Kesehatan', 'alat-kesehatan', 'Stethoscope', 1),
('Perawatan Tubuh', 'perawatan-tubuh', 'Sparkles', 1)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `is_active` = 1;

SET @cat_kesehatan = (SELECT id FROM categories WHERE slug = 'kesehatan-obat' LIMIT 1);
SET @cat_vitamin   = (SELECT id FROM categories WHERE slug = 'vitamin-suplemen' LIMIT 1);
SET @cat_batuk     = (SELECT id FROM categories WHERE slug = 'obat-batuk-flu' LIMIT 1);
SET @cat_alkes     = (SELECT id FROM categories WHERE slug = 'alat-kesehatan' LIMIT 1);
SET @cat_body      = (SELECT id FROM categories WHERE slug = 'perawatan-tubuh' LIMIT 1);

INSERT INTO `users` (
  `username`, `password`, `name`, `email`, `phone`, `role`, `balance`,
  `store_name`, `store_description`, `store_address`, `store_origin_id`, `store_origin_label`,
  `is_active`, `email_verified`
) VALUES
('toko_sehat_dummy', '$2b$10$5F2mIjXQYWAROfyevibHS.gCFSsJ4qqoRtDDSCMnToE9yk2oY0wJS', 'Toko Sehat Nusantara', 'tokosehat.dummy@happyshopping.id', '081234560001', 'seller', 0, 'Toko Sehat Nusantara', 'Menyediakan obat, vitamin, dan kebutuhan kesehatan harian.', 'Jl. Asia Afrika No. 10, Bandung', '5242', 'Bandung, Jawa Barat', 1, 1),
('toko_medika_dummy', '$2b$10$5F2mIjXQYWAROfyevibHS.gCFSsJ4qqoRtDDSCMnToE9yk2oY0wJS', 'Medika Care Official', 'medikacare.dummy@happyshopping.id', '081234560002', 'seller', 0, 'Medika Care Official', 'Alat kesehatan dan perawatan tubuh bergaransi resmi.', 'Jl. Sudirman No. 25, Jakarta Pusat', '5242', 'Jakarta Pusat, DKI Jakarta', 1, 1)
ON DUPLICATE KEY UPDATE `store_name` = VALUES(`store_name`), `is_active` = 1;

SET @seller1 = (SELECT id FROM users WHERE username = 'toko_sehat_dummy' LIMIT 1);
SET @seller2 = (SELECT id FROM users WHERE username = 'toko_medika_dummy' LIMIT 1);

INSERT INTO `products` (`seller_id`, `category_id`, `name`, `slug`, `description`, `price`, `weight`, `images`, `status`, `sold_count`) VALUES
(@seller1, @cat_vitamin, 'Enervon-C Multivitamin Botol 30 Tablet', 'dummy-enervon-c-30', '<p>Suplemen multivitamin Vitamin C 500mg dan Vitamin B Kompleks.</p>', 42000, 150, '["https://placehold.co/600x600/e8f5e9/1b5e20?text=Enervon-C+30"]', 'active', 48),
(@seller1, @cat_vitamin, 'Imboost Force Kaplet Daya Tahan Tubuh', 'dummy-imboost-force', '<p>Suplemen kesehatan dengan ekstrak Echinacea dan Zinc.</p>', 78000, 120, '["https://placehold.co/600x600/fff3e0/e65100?text=Imboost+Force"]', 'active', 35),
(@seller1, @cat_batuk, 'Siladex Sirup Batuk Tidak Berdahak 100ml', 'dummy-siladex-100ml', '<p>Sirup obat batuk bebas alkohol dan bebas gula.</p>', 21500, 220, '["https://placehold.co/600x600/e3f2fd/0d47a1?text=Siladex+100ml"]', 'active', 62),
(@seller1, @cat_kesehatan, 'Tolak Angin Cair Box 12 Sachet', 'dummy-tolak-angin-12', '<p>Obat herbal terstandar untuk meredakan masuk angin.</p>', 46000, 300, '["https://placehold.co/600x600/fffde7/f57f17?text=Tolak+Angin+12"]', 'active', 120),
(@seller1, @cat_kesehatan, 'Minyak Kayu Putih Cap Lang 120ml', 'dummy-kayu-putih-120ml', '<p>Membantu meredakan masuk angin dan perut kembung.</p>', 48500, 250, '["https://placehold.co/600x600/e8f5e9/2e7d32?text=Kayu+Putih+120ml"]', 'active', 89),
(@seller2, @cat_alkes, 'Termometer Digital Inframerah Non-Kontak', 'dummy-termometer-ir', '<p>Termometer dahi inframerah akurat dalam 1 detik.</p>', 145000, 350, '["https://placehold.co/600x600/ede7f6/4527a0?text=Termometer+IR"]', 'active', 27),
(@seller2, @cat_alkes, 'Oximeter Jari Digital SpO2 Pulse Monitor', 'dummy-oximeter-spo2', '<p>Alat pengukur kadar oksigen darah SpO2 layar OLED.</p>', 115000, 180, '["https://placehold.co/600x600/e0f7fa/006064?text=Oximeter+SpO2"]', 'active', 41),
(@seller2, @cat_alkes, 'Masker Medis 3-Ply Earloop Box 50 Pcs', 'dummy-masker-3ply-50', '<p>Masker medis 3 lapis isi 50 pcs per box.</p>', 25000, 280, '["https://placehold.co/600x600/e1f5fe/01579b?text=Masker+3-Ply+50"]', 'active', 164),
(@seller2, @cat_body, 'Hand Sanitizer Gel Antiseptik 500ml Pump', 'dummy-handsanitizer-500ml', '<p>Hand sanitizer gel alkohol 70% dengan aloe vera.</p>', 34000, 600, '["https://placehold.co/600x600/fce4ec/880e4f?text=Hand+Sanitizer+500ml"]', 'active', 73),
(@seller2, @cat_body, 'Kotak P3K Lengkap Travel Kit 25 Item', 'dummy-p3k-kit-25', '<p>Paket pertolongan pertama lengkap 25 item.</p>', 95000, 850, '["https://placehold.co/600x600/ffebee/b71c1c?text=P3K+Kit+25+Item"]', 'active', 31)
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `price` = VALUES(`price`), `status` = 'active';
