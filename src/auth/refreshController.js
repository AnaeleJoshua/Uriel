const dbInitialization = require("../models/modelInit");
const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  safeTokenEquals,
} = require("../utils/utility");
const jwt = require("jsonwebtoken");
const logger = require("../config/logger");

const handleRefresh = async (req, res) => {
  try {
    const tokenFromCookie = req.cookies?.["refresh-token"] || null;
    if (!tokenFromCookie) {
      return res.status(401).json({
        status: "error",
        message: "Refresh token required",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(tokenFromCookie, process.env.REFRESH_TOKEN_SECRET, {
        algorithms: ["HS256"],
      });
    } catch (err) {
      logger.warn({ reason: err.name }, "Refresh token verification failed");
      return res.status(401).json({
        status: "error",
        message: "Invalid or expired refresh token",
      });
    }

    if (decoded.type && decoded.type !== "refresh") {
      return res.status(401).json({
        status: "error",
        message: "Invalid or expired refresh token",
      });
    }

    const { models } = await dbInitialization;
    const { User } = models;
    const user = await User.findOne({ where: { userId: decoded.userId } });

    const incomingHash = hashToken(tokenFromCookie);
    if (!user || !safeTokenEquals(user.refreshToken, incomingHash)) {
      // Possible token reuse: revoke stored session if user exists
      if (user && user.refreshToken) {
        logger.warn(
          { userId: user.userId },
          "Refresh token mismatch detected; revoking stored refresh token",
        );
        await user.update({ refreshToken: null });
      }
      return res.status(401).json({
        status: "error",
        message: "Invalid or expired refresh token",
      });
    }

    const newRefreshToken = generateRefreshToken(user.email, user.userId);
    await user.update({ refreshToken: hashToken(newRefreshToken) });

    const isProduction = process.env.NODE_ENV === "production";
    res.cookie("refresh-token", newRefreshToken, {
      httpOnly: true,
      sameSite: isProduction ? "None" : "Lax",
      secure: isProduction,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const accessToken = generateAccessToken(user.email, user.userId);

    return res.status(200).json({
      status: "success",
      message: "Access token refreshed successfully",
      data: {
        accessToken,
      },
    });
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message } },
      "Error in handleRefresh",
    );
    return res.status(500).json({
      status: "error",
      message: "An unexpected error occurred",
    });
  }
};

module.exports = handleRefresh;
