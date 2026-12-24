const dbInitialization = require("../models/modelInit");
const jwt = require("jsonwebtoken");
const redisClient = require("../config/redisClient");
const { hashToken, safeTokenEquals } = require("../utils/utility");
const logger = require("../config/logger");

const logOut = async (req, res) => {
  try {
    const refreshToken = req.cookies?.["refresh-token"];
    const userId = req.user?.userId;
    const token = req.user?.accessToken;

    if (!userId || !token) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    // Blacklist current access token in Redis until it expires
    const decoded = jwt.decode(token);
    const exp = decoded?.exp;
    const isProduction = process.env.NODE_ENV === "production";
    if (exp) {
      if (!redisClient?.isOpen) {
        if (isProduction) {
          logger.error(
            { userId },
            "Redis unavailable during logout; cannot blacklist token",
          );
          return res.status(503).json({
            status: "error",
            message: "Authentication service unavailable",
          });
        }
        logger.warn(
          { userId },
          "Redis unavailable during logout; skipping token blacklisting in non-production",
        );
      } else {
        const ttl = exp - Math.floor(Date.now() / 1000);
        if (ttl > 0) {
          await redisClient.setEx(`bl_${token}`, ttl, "blacklisted");
        }
      }
    }

    const { models } = await dbInitialization;
    const { User } = models;
    const user = await User.findByPk(userId);
    if (
      user &&
      (!refreshToken ||
        safeTokenEquals(user.refreshToken, hashToken(refreshToken)))
    ) {
      user.refreshToken = null;
      await user.save();
    }

    res.clearCookie("refresh-token", {
      httpOnly: true,
      sameSite: isProduction ? "None" : "Lax",
      secure: isProduction,
    });

    return res.status(200).json({
      status: "success",
      message: "Logout successful",
    });
  } catch (err) {
    logger.error(
      { err: { name: err.name, message: err.message }, userId: req.user?.userId },
      "Logout error",
    );
    return res.status(500).json({
      status: "error",
      message: "Logout failed",
    });
  }
};

module.exports = logOut;
