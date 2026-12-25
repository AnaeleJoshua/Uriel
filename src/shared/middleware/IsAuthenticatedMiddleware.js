const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const defaultLogger = require("../../config/logger");
const defaultRedisClient = require("../../config/redisClient");

dotenv.config();

/**
 * Creates JWT authentication middleware with injectable Redis blacklist client,
 * secret resolver, environment check, and logger.
 */
function createAuthMiddleware({
  redisClient = defaultRedisClient,
  getSecret = () => process.env.ACCESS_TOKEN_SECRET,
  isProduction = () => process.env.NODE_ENV === "production",
  logger = defaultLogger,
} = {}) {
  async function isTokenBlacklisted(token) {
    const prod = isProduction();

    if (!redisClient?.isOpen) {
      if (prod) {
        const err = new Error("Redis client is not connected");
        err.code = "REDIS_UNAVAILABLE";
        throw err;
      }
      logger.warn(
        "Redis unavailable; skipping token blacklist check in non-production",
      );
      return false;
    }

    try {
      const result = await redisClient.get(`bl_${token}`);
      return Boolean(result);
    } catch (err) {
      logger.error(
        { err: { name: err.name, message: err.message } },
        "Token blacklist check failed",
      );
      if (prod) {
        const unavailableErr = new Error("Token blacklist check failed");
        unavailableErr.code = "REDIS_UNAVAILABLE";
        throw unavailableErr;
      }
      return false;
    }
  }

  async function check(req, res, next) {
    const authHeader = req.headers["authorization"];

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const secret = getSecret();
    if (!secret) {
      logger.error("ACCESS_TOKEN_SECRET is not configured");
      return res.status(500).json({
        status: "error",
        message: "Internal server error",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        clockTolerance: 5,
      });
    } catch (err) {
      logger.warn(
        { path: req.path, reason: err.name },
        "Access token verification failed",
      );
      return res.status(401).json({
        status: "error",
        message: "Invalid or expired access token",
      });
    }

    if (decoded.type && decoded.type !== "access") {
      return res.status(401).json({
        status: "error",
        message: "Invalid or expired access token",
      });
    }

    let blacklisted;
    try {
      blacklisted = await isTokenBlacklisted(token);
    } catch (err) {
      logger.error(
        { err: { name: err.name, message: err.message }, path: req.path },
        "Rejecting request because token blacklist could not be verified",
      );
      return res.status(503).json({
        status: "error",
        message: "Authentication service unavailable",
      });
    }

    if (blacklisted) {
      return res.status(401).json({
        status: "error",
        message: "Token has been revoked. Please login again.",
      });
    }

    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      accessToken: token,
    };

    return next();
  }

  return { check };
}

const defaultAuthMiddleware = createAuthMiddleware();
defaultAuthMiddleware.createAuthMiddleware = createAuthMiddleware;

module.exports = defaultAuthMiddleware;
