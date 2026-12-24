const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const { createId } = require("@paralleldrive/cuid2");
const {
  generateAccessToken,
  generateRefreshToken,
  generateRandomToken,
  encryptPassword,
  hashToken,
  safeTokenEquals,
} = require("../../utils/utility");
const { ORG_ROLES } = require("../../shared/constants/roles");
const { AppError, UnauthorizedError } = require("../../shared/errors");
const logger = require("../../config/logger");
const AUTH_EVENTS = require("./auth.events");

class AuthService {
  constructor({ userRepository, models, sequelize, eventBus, redisClient }) {
    this.userRepository = userRepository;
    this.models = models;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.redisClient = redisClient;
  }

  async register(payload, hostUrl) {
    const payloadEmail = payload.email.trim().toLowerCase();
    const transaction = await this.sequelize.transaction();

    let newUser;
    let newOrganisation;
    let accessToken;
    let refreshToken;

    try {
      const existingUser = await this.userRepository.findByEmail(payloadEmail, {
        transaction,
      });
      if (existingUser) {
        await transaction.rollback();
        throw new AppError("User already exists", 409);
      }

      const encryptedPassword = await encryptPassword(payload.password);
      const userId = createId();

      newUser = await this.userRepository.create(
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
      newOrganisation = await this.models.Organisation.create(
        {
          orgId,
          orgName: `${newUser.firstName}'s Organisation`,
          description: `${newUser.firstName}'s organisation`,
          createdBy: `${newUser.firstName} ${newUser.lastName}`,
          ownerId: newUser.userId,
        },
        { transaction },
      );

      await this.models.UserOrganisation.create(
        {
          userId: newUser.userId,
          orgId: newOrganisation.orgId,
          role: ORG_ROLES.OWNER,
        },
        { transaction },
      );

      accessToken = generateAccessToken(payloadEmail, newUser.userId);
      refreshToken = generateRefreshToken(payloadEmail, newUser.userId);

      await newUser.update(
        { refreshToken: hashToken(refreshToken) },
        { transaction },
      );

      await transaction.commit();
    } catch (error) {
      if (!transaction.finished) {
        await transaction.rollback().catch(() => {});
      }
      throw error;
    }

    const emailStatus = process.env.SENDGRID_API_KEY
      ? "Confirmation email queued"
      : "Email confirmation not configured in this environment";

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.USER_REGISTERED, {
        user: newUser,
        hostUrl,
      });
    }

    return {
      accessToken,
      refreshToken,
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
    };
  }

  async login({ email: rawEmail, password }) {
    const email = rawEmail ? rawEmail.trim().toLowerCase() : null;
    if (!email || !password) {
      throw new AppError("Email and password are required", 400);
    }

    const user = await this.userRepository.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError("Invalid credentials");
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      throw new UnauthorizedError("Invalid credentials");
    }

    const accessToken = generateAccessToken(user.email, user.userId);
    const refreshToken = generateRefreshToken(user.email, user.userId);

    user.refreshToken = hashToken(refreshToken);
    await user.save();

    return {
      accessToken,
      refreshToken,
      user: {
        userId: user.userId,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
      },
    };
  }

  async logout({ userId, accessToken, refreshTokenFromCookie }) {
    if (!userId || !accessToken) {
      throw new UnauthorizedError("Authentication required");
    }

    const decoded = jwt.decode(accessToken);
    const exp = decoded?.exp;
    const isProduction = process.env.NODE_ENV === "production";

    if (exp) {
      if (!this.redisClient?.isOpen) {
        if (isProduction) {
          logger.error(
            { userId },
            "Redis unavailable during logout; cannot blacklist token",
          );
          throw new AppError("Authentication service unavailable", 503);
        }
        logger.warn(
          { userId },
          "Redis unavailable during logout; skipping token blacklisting in non-production",
        );
      } else {
        const ttl = exp - Math.floor(Date.now() / 1000);
        if (ttl > 0) {
          await this.redisClient.setEx(`bl_${accessToken}`, ttl, "blacklisted");
        }
      }
    }

    const user = await this.userRepository.findById(userId);
    if (
      user &&
      (!refreshTokenFromCookie ||
        safeTokenEquals(user.refreshToken, hashToken(refreshTokenFromCookie)))
    ) {
      user.refreshToken = null;
      await user.save();
    }

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.USER_LOGGED_OUT, { userId });
    }
  }

  async refreshToken(tokenFromCookie) {
    if (!tokenFromCookie) {
      throw new UnauthorizedError("Refresh token required");
    }

    let decoded;
    try {
      decoded = jwt.verify(tokenFromCookie, process.env.REFRESH_TOKEN_SECRET, {
        algorithms: ["HS256"],
      });
    } catch (err) {
      logger.warn({ reason: err.name }, "Refresh token verification failed");
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    if (decoded.type && decoded.type !== "refresh") {
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    const user = await this.userRepository.findById(decoded.userId);
    const incomingHash = hashToken(tokenFromCookie);

    if (!user || !safeTokenEquals(user.refreshToken, incomingHash)) {
      if (user && user.refreshToken) {
        logger.warn(
          { userId: user.userId },
          "Refresh token mismatch detected; revoking stored refresh token",
        );
        await user.update({ refreshToken: null });
      }
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    const newRefreshToken = generateRefreshToken(user.email, user.userId);
    await user.update({ refreshToken: hashToken(newRefreshToken) });

    const accessToken = generateAccessToken(user.email, user.userId);

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  async confirmEmail(token) {
    if (!token || typeof token !== "string") {
      throw new AppError("Invalid or expired confirmation token", 400);
    }

    const user = await this.userRepository.findOne({
      confirmationCode: hashToken(token),
      confirmationExpires: { [Op.gt]: new Date() },
    });

    if (!user) {
      throw new AppError("Invalid or expired confirmation token", 400);
    }

    user.isVerified = true;
    user.confirmationCode = null;
    user.confirmationExpires = null;
    await user.save();
  }

  async requestPasswordReset(rawEmail, hostUrl) {
    if (!rawEmail || typeof rawEmail !== "string") {
      throw new AppError("Valid email is required", 400);
    }

    const email = rawEmail.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(email);

    // Prevent account enumeration: silently succeed when email does not exist
    if (!user) {
      return;
    }

    const rawToken = generateRandomToken();
    const expirationDate = new Date(Date.now() + 60 * 60 * 1000);

    user.resetPasswordCode = hashToken(rawToken);
    user.resetPasswordExpires = expirationDate;
    await user.save();

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.PASSWORD_RESET_REQUESTED, {
        user,
        rawToken,
        hostUrl,
      });
    }
  }

  async confirmPasswordReset({ token, password }) {
    if (!token || typeof token !== "string") {
      throw new AppError("Invalid or expired reset token", 400);
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      throw new AppError("Password must be at least 8 characters long", 400);
    }

    const user = await this.userRepository.findOne({
      resetPasswordCode: hashToken(token),
      resetPasswordExpires: { [Op.gt]: new Date() },
    });

    if (!user) {
      throw new AppError("Invalid or expired reset token", 400);
    }

    user.password = await encryptPassword(password);
    user.resetPasswordCode = null;
    user.resetPasswordExpires = null;
    user.refreshToken = null;
    await user.save();

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.PASSWORD_RESET_COMPLETED, {
        userId: user.userId,
      });
    }
  }
}

module.exports = AuthService;
