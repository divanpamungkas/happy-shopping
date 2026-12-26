const mysql = require("mysql2/promise");
const dotenv = require("dotenv");

dotenv.config();

// Tuned MySQL2 connection pool untuk menangani traffic tinggi dengan efisien
const poolLimit = Math.max(
  10,
  Math.min(100, parseInt(process.env.DB_POOL_LIMIT || "25", 10) || 25),
);

const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "happy_shopping",
  waitForConnections: true,
  connectionLimit: poolLimit,
  queueLimit: 100,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  connectTimeout: 10000,
  namedPlaceholders: false,
});

module.exports = db;
