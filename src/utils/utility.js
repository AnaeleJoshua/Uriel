const {
  hashPassword,
  comparePassword,
  generateRandomToken,
  hashToken,
  safeTokenEquals,
} = require("../shared/utils/hash");
const {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
} = require("../shared/utils/tokens");

/**
 * Backwards-compatible facade re-exporting canonical helpers from
 * `src/shared/utils/hash.js` and `src/shared/utils/tokens.js`.
 */
module.exports = {
  encryptPassword: hashPassword,
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  decodeToken,
  generateRandomToken,
  hashToken,
  safeTokenEquals,
};
