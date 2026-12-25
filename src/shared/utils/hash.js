const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const SALT_ROUNDS = 10;

/**
 * Hash a plain-text password.
 * @param {string} password
 * @returns {Promise<string>} Hashed password
 */
function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Compare a plain-text password against a hash.
 * @param {string} password
 * @param {string} hash
 * @returns {Promise<boolean>}
 */
function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Generate a cryptographically random hex token.
 * @param {number} [bytes=32]
 * @returns {string}
 */
function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("hex");
}

/**
 * Hash a token deterministically using SHA-256 for storage/lookup.
 * @param {string} token
 * @returns {string}
 */
function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

/**
 * Constant-time string comparison for token hashes.
 * @param {string} stored
 * @param {string} candidate
 * @returns {boolean}
 */
function safeTokenEquals(stored, candidate) {
  if (!stored || !candidate) return false;
  const a = Buffer.from(String(stored));
  const b = Buffer.from(String(candidate));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  hashPassword,
  comparePassword,
  generateRandomToken,
  hashToken,
  safeTokenEquals,
};
