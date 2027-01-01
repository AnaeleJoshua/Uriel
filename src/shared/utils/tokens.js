const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");

function parseExpiration(rawExp, fallback) {
  if (!rawExp) return fallback;
  return /^\d+$/.test(rawExp) ? Number(rawExp) : rawExp;
}

function generateToken(payload, secret, expiresIn) {
  return jwt.sign(payload, secret, { algorithm: "HS256", expiresIn });
}

/**
 * Generate a short-lived HS256 access token tagged with `type: "access"`.
 */
function generateAccessToken(email, userId, options = {}) {
  const payload = { email, userId, type: "access" };
  const secret = options.secret || process.env.ACCESS_TOKEN_SECRET;
  const expiration = parseExpiration(
    options.expiresIn || process.env.JWT_ACCESS_EXPIRATION,
    "15m",
  );
  return generateToken(payload, secret, expiration);
}

/**
 * Generate a long-lived HS256 refresh token tagged with `type: "refresh"` and
 * a unique `jti` so rapid rotations produce distinct tokens and hashes.
 */
function generateRefreshToken(email, userId, options = {}) {
  const payload = {
    email,
    userId,
    type: "refresh",
    jti: options.jti || crypto.randomUUID(),
  };
  const secret = options.secret || process.env.REFRESH_TOKEN_SECRET;
  const expiration = parseExpiration(
    options.expiresIn ||
      process.env.REFRESH_TOKEN_EXPIRATION ||
      process.env.JWT_REFRESH_EXPIRATION,
    "7d",
  );
  return generateToken(payload, secret, expiration);
}

function verifyAccessToken(token, secret = process.env.ACCESS_TOKEN_SECRET) {
  return jwt.verify(token, secret, { algorithms: ["HS256"] });
}

function verifyRefreshToken(token, secret = process.env.REFRESH_TOKEN_SECRET) {
  return jwt.verify(token, secret, { algorithms: ["HS256"] });
}

function decodeToken(token) {
  return jwt.decode(token);
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
};
