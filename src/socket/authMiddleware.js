const jwt = require("jsonwebtoken");
const defaultConfig = require("../config");
const defaultLogger = require("../config/logger");
const defaultRedisClient = require("../config/redisClient");

/**
 * Creates a Socket.IO authentication middleware aligned with HTTP JWT auth
 * and Redis token blacklisting.
 */
function createSocketAuth({
  getSecret = () => defaultConfig.jwt.accessSecret || process.env.ACCESS_TOKEN_SECRET,
  redisClient = defaultRedisClient,
  isProduction = () => process.env.NODE_ENV === "production",
  logger = defaultLogger,
} = {}) {
  return async function socketAuth(socket, next) {
    const authHeader = socket.handshake?.headers?.authorization;
    const token =
      socket.handshake?.auth?.token ||
      (authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : null);

    if (!token) {
      return next(new Error("Authentication required"));
    }

    const secret = getSecret();
    if (!secret) {
      logger.error("ACCESS_TOKEN_SECRET is not configured for Socket.IO");
      return next(new Error("Authentication service unavailable"));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, secret, {
        algorithms: ["HS256"],
        clockTolerance: 5,
      });
    } catch (err) {
      logger.warn(
        { reason: err.name, socketId: socket.id },
        "Socket authentication failed",
      );
      return next(new Error("Invalid or expired access token"));
    }

    if (decoded.type && decoded.type !== "access") {
      return next(new Error("Invalid or expired access token"));
    }

    if (redisClient?.isOpen) {
      try {
        const blacklisted = await redisClient.get(`bl_${token}`);
        if (blacklisted) {
          return next(new Error("Token has been revoked"));
        }
      } catch (err) {
        logger.error(
          { err: { name: err.name, message: err.message } },
          "Socket token blacklist check failed",
        );
        if (isProduction()) {
          return next(new Error("Authentication service unavailable"));
        }
      }
    } else if (isProduction()) {
      return next(new Error("Authentication service unavailable"));
    }

    socket.user = {
      userId: decoded.userId,
      email: decoded.email,
    };

    return next();
  };
}

const defaultSocketAuth = createSocketAuth();
defaultSocketAuth.createSocketAuth = createSocketAuth;

module.exports = defaultSocketAuth;
