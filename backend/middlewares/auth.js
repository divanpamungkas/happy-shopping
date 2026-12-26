const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "happy_shopping_secret";
const MEMBER_ROLES = ["pembeli", "seller"];
const isMember = (role) => MEMBER_ROLES.includes(role);
const isStoreOwner = (user, sellerId) =>
  user.role === "admin" || user.id === sellerId;

const authenticateToken = (req, res, next) => {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (!token) {
    return res
      .status(401)
      .json({ success: false, message: "Token tidak ditemukan." });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ success: false, message: "Sesi habis atau token tidak valid." });
  }
};

const authorizeRoles =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ success: false, message: "Akses ditolak." });
    }
    next();
  };

module.exports = {
  JWT_SECRET,
  MEMBER_ROLES,
  isMember,
  isStoreOwner,
  authenticateToken,
  authorizeRoles,
};
