const dbInitialization = require("../models/modelInit");
const {
  generateAccessToken,
  generateRefreshToken,
  encryptPassword,
  hashToken,
} = require("../utils/utility");
const sendConfirmationEmail = require("../utils/emailConfirmation");
const { createId } = require("@paralleldrive/cuid2");
const logger = require("../config/logger");
const { ORG_ROLES } = require("../shared/constants/roles");

const handleRegister = async (req, res) => {
  try {
    const { sequelize, models } = await dbInitialization;
    const { User, Organisation, UserOrganisation } = models;

    const payload = req.body;
    const payloadEmail = payload.email.trim().toLowerCase();

    const transaction = await sequelize.transaction();
    let newUser;
    let newOrganisation;
    let accessToken;
    let refreshToken;

    try {
      const existingUser = await User.findOne({
        where: { email: payloadEmail },
        transaction,
      });
      if (existingUser) {
        await transaction.rollback();
        return res.status(409).json({
          status: "error",
          message: "User already exists",
        });
      }

      const encryptedPassword = await encryptPassword(payload.password);
      const userId = createId();

      newUser = await User.create(
        {
          userId,
          email: payloadEmail,
          password: encryptedPassword,
          firstName: payload.firstName.trim(),
          lastName: payload.lastName.trim(),
          phone: payload.phone ? payload.phone.trim() : null,
        },
        { transaction },
      );

      const orgId = createId();
      newOrganisation = await Organisation.create(
        {
          orgId,
          orgName: `${newUser.firstName}'s Organisation`,
          description: `${newUser.firstName}'s organisation`,
          createdBy: `${newUser.firstName} ${newUser.lastName}`,
          ownerId: newUser.userId,
        },
        { transaction },
      );

      await UserOrganisation.create(
        {
          userId: newUser.userId,
          orgId: newOrganisation.orgId,
          role: ORG_ROLES.OWNER,
        },
        { transaction },
      );

      accessToken = generateAccessToken(payloadEmail, newUser.userId);
      refreshToken = generateRefreshToken(payloadEmail, newUser.userId);

      // Store hashed refresh token in DB
      await newUser.update(
        { refreshToken: hashToken(refreshToken) },
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }

    // Post-commit external side effect: do not hold DB transaction open for email
    let emailStatus = "Confirmation email queued";
    if (process.env.SENDGRID_API_KEY) {
      const baseUrl =
        process.env.APP_BASE_URL || `${req.protocol}://${req.get("host")}`;
      sendConfirmationEmail(newUser, baseUrl).catch((emailErr) => {
        logger.error(
          {
            userId: newUser.userId,
            err: { name: emailErr.name, message: emailErr.message },
          },
          "Post-registration confirmation email failed",
        );
      });
    } else {
      emailStatus = "Email confirmation not configured in this environment";
    }

    const isProduction = process.env.NODE_ENV === "production";
    res.cookie("refresh-token", refreshToken, {
      httpOnly: true,
      sameSite: isProduction ? "None" : "Lax",
      secure: isProduction,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(201).json({
      status: "success",
      message: "Registration successful",
      data: {
        accessToken,
        user: {
          userId: newUser.userId,
          firstName: newUser.firstName,
          lastName: newUser.lastName,
          email: newUser.email,
          phone: newUser.phone,
          organisation_name: newOrganisation.orgName,
          organisation_id: newOrganisation.orgId,
          email_status: emailStatus,
        },
      },
    });
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message } },
      "Registration error",
    );
    return res.status(500).json({
      status: "error",
      message: "An error occurred during registration",
    });
  }
};

module.exports = handleRegister;
