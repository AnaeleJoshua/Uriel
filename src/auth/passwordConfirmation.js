const sendEmail = require("../utils/sendEmail");
const dbInitialization = require("../models/modelInit");
const {
  generateRandomToken,
  encryptPassword,
  hashToken,
} = require("../utils/utility");
const ejs = require("ejs");
const path = require("path");
const { Op } = require("sequelize");
const logger = require("../config/logger");

const templatePath = path.join(
  __dirname,
  "../email_templates",
  "password.ejs",
);

const renderTemplate = (data) => {
  return new Promise((resolve, reject) => {
    ejs.renderFile(templatePath, data, (err, html) => {
      if (err) {
        logger.error(
          { err: { name: err.name, message: err.message } },
          "Error rendering password reset template",
        );
        reject(err);
      } else {
        resolve(html);
      }
    });
  });
};

const GENERIC_RESET_RESPONSE =
  "If an account with that email exists, a password reset link has been sent.";

async function sendPasswordResetMail(req, res) {
  try {
    const rawEmail = req.body?.email;
    if (!rawEmail || typeof rawEmail !== "string") {
      return res.status(400).json({
        status: "error",
        message: "Valid email is required",
      });
    }

    const email = rawEmail.trim().toLowerCase();
    const {
      models: { User },
    } = await dbInitialization;

    const user = await User.findOne({ where: { email } });
    // Prevent account enumeration: return identical 200 response when email is not found
    if (!user) {
      return res.status(200).json({
        status: "success",
        message: GENERIC_RESET_RESPONSE,
      });
    }

    const rawToken = generateRandomToken();
    const expirationDate = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    user.resetPasswordCode = hashToken(rawToken);
    user.resetPasswordExpires = expirationDate;
    await user.save();

    const hostUrl =
      process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const confirmationUrl = `${hostUrl}/new_password_form.html?token=${rawToken}`;

    const data = {
      name: user.firstName,
      confirmationUrl,
      siteUrl: "uriel.com",
      logoUrl: `${hostUrl}/images/uriel_bg.png`,
      User_name: user.firstName,
      User_email: user.email,
      companyName: "Uriel",
      expiryHours: 1,
    };

    const htmlContent = await renderTemplate(data);
    await sendEmail(user.email, "Password Recovery", htmlContent);

    return res.status(200).json({
      status: "success",
      message: GENERIC_RESET_RESPONSE,
    });
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message } },
      "Error sending password reset email",
    );
    return res.status(500).json({
      status: "error",
      message: "Failed to process password reset request",
    });
  }
}

async function confirmPassword(req, res) {
  try {
    const { token, password } = req.body || {};
    if (!token || typeof token !== "string") {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired reset token",
      });
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      return res.status(400).json({
        status: "error",
        message: "Password must be at least 8 characters long",
      });
    }

    const {
      models: { User },
    } = await dbInitialization;

    const user = await User.findOne({
      where: {
        resetPasswordCode: hashToken(token),
        resetPasswordExpires: { [Op.gt]: new Date() },
      },
    });

    if (!user) {
      return res.status(400).json({
        status: "error",
        message: "Invalid or expired reset token",
      });
    }

    const encryptedPassword = await encryptPassword(password);
    user.password = encryptedPassword;
    user.resetPasswordCode = null;
    user.resetPasswordExpires = null;
    // Invalidate existing refresh tokens/sessions on password reset
    user.refreshToken = null;
    await user.save();

    return res.redirect("/password-reset-success.html");
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message } },
      "Error confirming password reset",
    );
    return res.status(500).json({
      status: "error",
      message: "Failed to reset password",
    });
  }
}

module.exports = { sendPasswordResetMail, confirmPassword };
