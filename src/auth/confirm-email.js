const dbInitialization = require("../models/modelInit");
const path = require("path");
const { Op } = require("sequelize");
const { hashToken } = require("../utils/utility");
const logger = require("../config/logger");

async function confirmEmail(req, res) {
  try {
    const token = req.query?.token;
    if (!token || typeof token !== "string") {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired confirmation token",
      });
    }

    const { models } = await dbInitialization;
    const { User } = models;

    const hashedToken = hashToken(token);
    const user = await User.findOne({
      where: {
        confirmationCode: hashedToken,
        confirmationExpires: { [Op.gt]: new Date() },
      },
    });

    if (!user) {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired confirmation token",
      });
    }

    user.isVerified = true;
    user.confirmationCode = null;
    user.confirmationExpires = null;
    await user.save();

    return res.sendFile(
      path.join(__dirname, "../public", "email-confirmation-success.html"),
    );
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message } },
      "Email confirmation error",
    );
    return res.status(500).json({
      status: "error",
      message: "Failed to confirm email",
    });
  }
}

module.exports = confirmEmail;
