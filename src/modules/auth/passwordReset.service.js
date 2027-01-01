const defaultHash = require("../../shared/utils/hash");
const { AppError } = require("../../shared/errors");
const AUTH_EVENTS = require("./auth.events");

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/**
 * Single responsibility: password reset request & confirmation lifecycle.
 */
class PasswordResetService {
  constructor({
    userRepository,
    refreshTokenRepository,
    eventBus,
    tokenService = defaultHash,
    passwordHasher = { hash: defaultHash.hashPassword },
  }) {
    this.userRepository = userRepository;
    this.refreshTokenRepository = refreshTokenRepository;
    this.eventBus = eventBus;
    this.tokenService = tokenService;
    this.passwordHasher = passwordHasher;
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
    const expirationDate = new Date(Date.now() + RESET_TOKEN_TTL_MS);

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

    if (this.refreshTokenRepository) {
      await this.refreshTokenRepository.revokeAllForUser(user.userId);
    }

    if (this.eventBus) {
      this.eventBus.emit(AUTH_EVENTS.PASSWORD_RESET_COMPLETED, {
        userId: user.userId,
      });
    }
  }
}

module.exports = PasswordResetService;
