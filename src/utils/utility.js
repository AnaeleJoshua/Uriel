const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const generateToken = (payload, secret, expiresIn) => {
  return jwt.sign(payload, secret, { algorithm: "HS256", expiresIn });
};

const generateAccessToken = (email, userId) => {
  const payload = { email, userId, type: "access" };
  const secret = process.env.ACCESS_TOKEN_SECRET;
  const rawExp = process.env.JWT_ACCESS_EXPIRATION;
  const expiration = rawExp
    ? /^\d+$/.test(rawExp)
      ? Number(rawExp)
      : rawExp
    : "15m";

  return generateToken(payload, secret, expiration);
};

const generateRefreshToken = (email, userId) => {
  const payload = { email, userId, type: "refresh" };
  const secret = process.env.REFRESH_TOKEN_SECRET;
  const expiration =
    process.env.REFRESH_TOKEN_EXPIRATION ||
    process.env.JWT_REFRESH_EXPIRATION ||
    "7d";

  return generateToken(payload, secret, expiration);
};

const generateRandomToken = () => {
  return crypto.randomBytes(32).toString("hex");
};

const hashToken = (token) => {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
};

const safeTokenEquals = (stored, candidate) => {
  if (!stored || !candidate) return false;
  const a = Buffer.from(String(stored));
  const b = Buffer.from(String(candidate));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

const encryptPassword = (password) => {
  return bcrypt.hash(password, 10);
};

module.exports = {
  encryptPassword,
  generateAccessToken,
  generateRefreshToken,
  generateRandomToken,
  hashToken,
  safeTokenEquals,
};
