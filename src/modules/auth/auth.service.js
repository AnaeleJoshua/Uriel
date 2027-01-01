const { createId } = require("@paralleldrive/cuid2");
const defaultHash = require("../../shared/utils/hash");
const defaultTokens = require("../../shared/utils/tokens");
const { ORG_ROLES } = require("../../shared/constants/roles");
const { AppError, UnauthorizedError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const defaultLogger = require("../../config/logger");
const AUTH_EVENTS = require("./auth.events");
const AuthTokenService = require("./token.service");
const EmailConfirmationService = require("./emailConfirmation.service");
const PasswordResetService = require("./passwordReset.service");

/**
 * Coordinates account registration, login, and logout.
 * Token rotation/revocation, email confirmation, and password reset live in
 * dedicated single-responsibility services injected via constructor.
 */
class AuthService {
  constructor({
    userRepository,
    organisationRepository,
    membershipRepository,
    refreshTokenRepository,
    sequelize,
    eventBus,
    redisClient,
    emailProvider,
    logger = defaultLogger,
    isProduction = () => process.env.NODE_ENV === "production",
    getRefreshSecret = () => process.env.REFRESH_TOKEN_SECRET,
    tokenService = { ...defaultTokens, ...defaultHash },
    passwordHasher = {
      hash: defaultHash.hashPassword,
      compare: defaultHash.comparePassword,
    },
    idGenerator = createId,
    authTokenService,
    emailConfirmationService,
    passwordResetService,
  }) {
    this.userRepository = userRepository;
    this.organisationRepository = organisationRepository;
    this.membershipRepository = membershipRepository;
    this.refreshTokenRepository = refreshTokenRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.emailProvider = emailProvider;
    this.passwordHasher = passwordHasher;
    this.idGenerator = idGenerator;

    this.authTokenService =
      authTokenService ||
      new AuthTokenService({
        userRepository,
        refreshTokenRepository,
        redisClient,
        logger,
        isProduction,
        getRefreshSecret,
        tokenService,
        idGenerator,
      });

    this.emailConfirmationService =
      emailConfirmationService ||
      new EmailConfirmationService({
        userRepository,
        tokenService,
      });

    this.passwordResetService =
      passwordResetService ||
      new PasswordResetService({
        userRepository,
        refreshTokenRepository,
        eventBus,
        tokenService,
        passwordHasher,
      });
  }

  async register(payload, hostUrl, meta = {}) {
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

        const tokens = this.authTokenService.issueTokenPair(
          payloadEmail,
          user.userId,
        );

        if (this.authTokenService.usesMultiDeviceSessions()) {
          await this.authTokenService.persistRefreshToken({
            userId: user.userId,
            refreshTokenHash: tokens.refreshTokenHash,
            deviceInfo: meta.deviceInfo,
            ipAddress: meta.ipAddress,
            transaction,
          });
        } else {
          await user.update(
            { refreshToken: tokens.refreshTokenHash },
            { transaction },
          );
        }

        return {
          newUser: user,
          newOrganisation: org,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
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

  async login({ email: rawEmail, password }, meta = {}) {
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

    const { accessToken, refreshToken, refreshTokenHash } =
      this.authTokenService.issueTokenPair(user.email, user.userId);

    if (this.authTokenService.usesMultiDeviceSessions()) {
      await this.authTokenService.persistRefreshToken({
        userId: user.userId,
        refreshTokenHash,
        deviceInfo: meta.deviceInfo,
        ipAddress: meta.ipAddress,
      });
    } else {
      user.refreshToken = refreshTokenHash;
      await user.save();
    }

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

    await this.authTokenService.revokeAccessToken({ userId, accessToken });
    await this.authTokenService.clearRefreshTokenIfMatching(
      userId,
      refreshTokenFromCookie,
    );

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.USER_LOGGED_OUT, { userId });
    }
  }

  async logoutAll({ userId, accessToken }) {
    if (!userId || !accessToken) {
      throw new UnauthorizedError("Authentication required");
    }

    await this.authTokenService.revokeAccessToken({ userId, accessToken });
    await this.authTokenService.revokeAllSessions(userId);

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.USER_LOGGED_OUT_ALL, { userId });
    }
  }

  refreshToken(tokenFromCookie, meta = {}) {
    return this.authTokenService.refreshToken(tokenFromCookie, meta);
  }

  confirmEmail(token) {
    return this.emailConfirmationService.confirmEmail(token);
  }

  requestPasswordReset(rawEmail, hostUrl) {
    return this.passwordResetService.requestPasswordReset(rawEmail, hostUrl);
  }

  confirmPasswordReset(payload) {
    return this.passwordResetService.confirmPasswordReset(payload);
  }
}

module.exports = AuthService;
