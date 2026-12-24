const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const logger = require("../../config/logger");
const redisClient = require("../../config/redisClient");

dotenv.config();

async function isTokenBlacklisted(token) {
  if (!redisClient?.isOpen) {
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
    return false;
  }
}

module.exports = {
  check: async (req, res, next) => {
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

    const secret = process.env.ACCESS_TOKEN_SECRET;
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

    const blacklisted = await isTokenBlacklisted(token);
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
  },
};
