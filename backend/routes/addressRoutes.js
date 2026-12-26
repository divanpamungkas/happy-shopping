const express = require("express");
const db = require("../config/db");
const { authenticateToken } = require("../middlewares/auth");

const router = express.Router();

router.get("/api/addresses", authenticateToken, async (req, res) => {
  try {
    const [rows] = await db.query(
      "SELECT * FROM user_addresses WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC, id DESC",
      [req.user.id],
    );
    res.json({ success: true, data: rows });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.post("/api/addresses", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const {
      label,
      recipient_name,
      recipient_phone,
      province_id,
      province_name,
      city_id,
      city_name,
      district_id,
      district_name,
      destination_id,
      destination_label,
      address_detail,
      is_default,
    } = req.body;

    if (
      !String(recipient_name || "").trim() ||
      !String(recipient_phone || "").trim() ||
      !String(address_detail || "").trim() ||
      !String(destination_id || city_id || "").trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Nama penerima, nomor HP, wilayah, dan alamat lengkap wajib diisi.",
      });
    }

    await conn.beginTransaction();
    const [existing] = await conn.query(
      "SELECT id FROM user_addresses WHERE user_id = ? FOR UPDATE",
      [req.user.id],
    );
    if (existing.length >= 3) {
      await conn.rollback();
      return res.status(400).json({
        success: false,
        message:
          "Maksimal 3 alamat tersimpan. Hapus salah satu alamat terlebih dahulu.",
      });
    }

    const makeDefault = existing.length === 0 || Boolean(is_default);
    if (makeDefault) {
      await conn.query(
        "UPDATE user_addresses SET is_default = 0 WHERE user_id = ?",
        [req.user.id],
      );
    }

    const [ins] = await conn.query(
      `INSERT INTO user_addresses (
        user_id, label, recipient_name, recipient_phone,
        province_id, province_name, city_id, city_name,
        district_id, district_name, destination_id, destination_label,
        address_detail, is_default
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id,
        String(label || "Rumah").trim().slice(0, 60) || "Rumah",
        String(recipient_name).trim().slice(0, 120),
        String(recipient_phone).trim().slice(0, 30),
        province_id ? String(province_id) : null,
        province_name ? String(province_name).slice(0, 120) : null,
        city_id ? String(city_id) : null,
        city_name ? String(city_name).slice(0, 120) : null,
        district_id ? String(district_id) : null,
        district_name ? String(district_name).slice(0, 120) : null,
        String(destination_id || district_id || city_id),
        destination_label ? String(destination_label).slice(0, 255) : null,
        String(address_detail).trim(),
        makeDefault ? 1 : 0,
      ],
    );

    await conn.commit();
    const [[saved]] = await db.query(
      "SELECT * FROM user_addresses WHERE id = ?",
      [ins.insertId],
    );
    res
      .status(201)
      .json({ success: true, message: "Alamat berhasil disimpan.", data: saved });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

router.put("/api/addresses/:id", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const addrId = parseInt(req.params.id, 10);
    const {
      label,
      recipient_name,
      recipient_phone,
      province_id,
      province_name,
      city_id,
      city_name,
      district_id,
      district_name,
      destination_id,
      destination_label,
      address_detail,
      is_default,
    } = req.body;

    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      "SELECT * FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE",
      [addrId, req.user.id],
    );
    if (!existing) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Alamat tidak ditemukan." });
    }

    if (is_default) {
      await conn.query(
        "UPDATE user_addresses SET is_default = 0 WHERE user_id = ?",
        [req.user.id],
      );
    }

    await conn.query(
      `UPDATE user_addresses SET
        label = ?, recipient_name = ?, recipient_phone = ?,
        province_id = ?, province_name = ?, city_id = ?, city_name = ?,
        district_id = ?, district_name = ?, destination_id = ?, destination_label = ?,
        address_detail = ?, is_default = ?
       WHERE id = ? AND user_id = ?`,
      [
        String(label || existing.label || "Rumah").trim().slice(0, 60),
        String(recipient_name || existing.recipient_name).trim().slice(0, 120),
        String(recipient_phone || existing.recipient_phone).trim().slice(0, 30),
        province_id !== undefined ? province_id : existing.province_id,
        province_name !== undefined ? province_name : existing.province_name,
        city_id !== undefined ? city_id : existing.city_id,
        city_name !== undefined ? city_name : existing.city_name,
        district_id !== undefined ? district_id : existing.district_id,
        district_name !== undefined ? district_name : existing.district_name,
        destination_id !== undefined ? destination_id : existing.destination_id,
        destination_label !== undefined
          ? destination_label
          : existing.destination_label,
        String(address_detail || existing.address_detail).trim(),
        is_default !== undefined ? (is_default ? 1 : 0) : existing.is_default,
        addrId,
        req.user.id,
      ],
    );

    await conn.commit();
    const [[updated]] = await db.query(
      "SELECT * FROM user_addresses WHERE id = ?",
      [addrId],
    );
    res.json({
      success: true,
      message: "Alamat berhasil diperbarui.",
      data: updated,
    });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

router.patch("/api/addresses/:id/default", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const addrId = parseInt(req.params.id, 10);
    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      "SELECT id FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE",
      [addrId, req.user.id],
    );
    if (!existing) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Alamat tidak ditemukan." });
    }
    await conn.query(
      "UPDATE user_addresses SET is_default = 0 WHERE user_id = ?",
      [req.user.id],
    );
    await conn.query(
      "UPDATE user_addresses SET is_default = 1 WHERE id = ? AND user_id = ?",
      [addrId, req.user.id],
    );
    await conn.commit();
    res.json({ success: true, message: "Alamat utama diperbarui." });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});

router.delete("/api/addresses/:id", authenticateToken, async (req, res) => {
  const conn = await db.getConnection();
  try {
    const addrId = parseInt(req.params.id, 10);
    await conn.beginTransaction();
    const [[existing]] = await conn.query(
      "SELECT id, is_default FROM user_addresses WHERE id = ? AND user_id = ? FOR UPDATE",
      [addrId, req.user.id],
    );
    if (!existing) {
      await conn.rollback();
      return res
        .status(404)
        .json({ success: false, message: "Alamat tidak ditemukan." });
    }
    await conn.query(
      "DELETE FROM user_addresses WHERE id = ? AND user_id = ?",
      [addrId, req.user.id],
    );
    if (existing.is_default) {
      const [rest] = await conn.query(
        "SELECT id FROM user_addresses WHERE user_id = ? ORDER BY updated_at DESC, id DESC LIMIT 1",
        [req.user.id],
      );
      if (rest.length) {
        await conn.query(
          "UPDATE user_addresses SET is_default = 1 WHERE id = ?",
          [rest[0].id],
        );
      }
    }
    await conn.commit();
    res.json({ success: true, message: "Alamat dihapus." });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ success: false, message: e.message });
  } finally {
    conn.release();
  }
});


module.exports = router;
