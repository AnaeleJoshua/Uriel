const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { createId } = require("@paralleldrive/cuid2");
const defaultTokenHelpers = require("../../utils/utility");
const { ORG_ROLES } = require("../../shared/constants/roles");
const { AppError, UnauthorizedError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const defaultLogger = require("../../config/logger");
const AUTH_EVENTS = require("./auth.events");

class AuthService {
  constructor({
    userRepository,
    organisationRepository,
    membershipRepository,
    sequelize,
    eventBus,
    redisClient,
    emailProvider,
    logger = defaultLogger,
    isProduction = () => process.env.NODE_ENV === "production",
    getRefreshSecret = () => process.env.REFRESH_TOKEN_SECRET,
    tokenService = defaultTokenHelpers,
    passwordHasher = {
      hash: defaultTokenHelpers.encryptPassword,
      compare: (plain, hash) => bcrypt.compare(plain, hash),
    },
    idGenerator = createId,
  }) {
    this.userRepository = userRepository;
    this.organisationRepository = organisationRepository;
    this.membershipRepository = membershipRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.redisClient = redisClient;
    this.emailProvider = emailProvider;
    this.logger = logger;
    this.isProduction =
      typeof isProduction === "function" ? isProduction : () => Boolean(isProduction);
    this.getRefreshSecret =
      typeof getRefreshSecret === "function"
        ? getRefreshSecret
        : () => getRefreshSecret;
    this.tokenService = tokenService;
    this.passwordHasher = passwordHasher;
    this.idGenerator = idGenerator;
  }

  async register(payload, hostUrl) {
    if (!this.organisationRepository || !this.membershipRepository) {
      throw new Error(
        "AuthService requires organisationRepository and membershipRepository for registration",
      );
    }

    const payloadEmail = payload.email.trim().toLowerCase();

    const { newUser, newOrganisation, accessToken, refreshToken } =
      await withTransaction(this.sequelize, async (transaction) => {
        const existingUser = await this.userRepository.findByEmail(
          payloadEmail,
          { transaction },
        );
        if (existingUser) {
          throw new AppError("User already exists", 409);
        }

        const encryptedPassword = await this.passwordHasher.hash(
          payload.password,
        );
        const userId = this.idGenerator();

        const user = await this.userRepository.create(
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

        const orgId = this.idGenerator();
        const org = await this.organisationRepository.create(
          {
            orgId,
            orgName: `${user.firstName}'s Organisation`,
            description: `${user.firstName}'s organisation`,
            createdBy: `${user.firstName} ${user.lastName}`,
            ownerId: user.userId,
          },
          { transaction },
        );

        await this.membershipRepository.addMember(
          {
            userId: user.userId,
            orgId: org.orgId,
            role: ORG_ROLES.OWNER,
          },
          { transaction },
        );

        const access = this.tokenService.generateAccessToken(
          payloadEmail,
          user.userId,
        );
        const refresh = this.tokenService.generateRefreshToken(
          payloadEmail,
          user.userId,
        );

        await user.update(
          { refreshToken: this.tokenService.hashToken(refresh) },
          { transaction },
        );

        return {
          newUser: user,
          newOrganisation: org,
          accessToken: access,
          refreshToken: refresh,
        };
      });

    const emailStatus = this.emailProvider?.isConfigured()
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

    const isPasswordValid = await this.passwordHasher.compare(
      password,
      user.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedError("Invalid credentials");
    }

    const accessToken = this.tokenService.generateAccessToken(
      user.email,
      user.userId,
    );
    const refreshToken = this.tokenService.generateRefreshToken(
      user.email,
      user.userId,
    );

    user.refreshToken = this.tokenService.hashToken(refreshToken);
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
    const isProd = this.isProduction();

    if (exp) {
      if (!this.redisClient?.isOpen) {
        if (isProd) {
          this.logger.error(
            { userId },
            "Redis unavailable during logout; cannot blacklist token",
          );
          throw new AppError("Authentication service unavailable", 503);
        }
        this.logger.warn(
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
        this.tokenService.safeTokenEquals(
          user.refreshToken,
          this.tokenService.hashToken(refreshTokenFromCookie),
        ))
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
      decoded = jwt.verify(tokenFromCookie, this.getRefreshSecret(), {
        algorithms: ["HS256"],
      });
    } catch (err) {
      this.logger.warn({ reason: err.name }, "Refresh token verification failed");
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    if (decoded.type && decoded.type !== "refresh") {
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    const user = await this.userRepository.findById(decoded.userId);
    const incomingHash = this.tokenService.hashToken(tokenFromCookie);

    if (
      !user ||
      !this.tokenService.safeTokenEquals(user.refreshToken, incomingHash)
    ) {
      if (user && user.refreshToken) {
        this.logger.warn(
          { userId: user.userId },
          "Refresh token mismatch detected; revoking stored refresh token",
        );
        await user.update({ refreshToken: null });
      }
      throw new UnauthorizedError("Invalid or expired refresh token");
    }

    const newRefreshToken = this.tokenService.generateRefreshToken(
      user.email,
      user.userId,
    );
    await user.update({
      refreshToken: this.tokenService.hashToken(newRefreshToken),
    });

    const accessToken = this.tokenService.generateAccessToken(
      user.email,
      user.userId,
    );

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  async confirmEmail(token) {
    if (!token || typeof token !== "string") {
      throw new AppError("Invalid or expired confirmation token", 400);
    }

    const user = await this.userRepository.findByValidConfirmationToken(
      this.tokenService.hashToken(token),
      new Date(),
    );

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

    const rawToken = this.tokenService.generateRandomToken();
    const expirationDate = new Date(Date.now() + 60 * 60 * 1000);

    user.resetPasswordCode = this.tokenService.hashToken(rawToken);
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

    const user = await this.userRepository.findByValidResetToken(
      this.tokenService.hashToken(token),
      new Date(),
    );

    if (!user) {
      throw new AppError("Invalid or expired reset token", 400);
    }

    user.password = await this.passwordHasher.hash(password);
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
