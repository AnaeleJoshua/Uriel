const defaultTokens = require("../../shared/utils/tokens");
const defaultHash = require("../../shared/utils/hash");
const { AppError, UnauthorizedError } = require("../../shared/errors");
const defaultLogger = require("../../config/logger");

/**
 * Single responsibility: JWT access/refresh token issuance, rotation,
 * verification, and revocation/blacklisting.
 */
class AuthTokenService {
  constructor({
    userRepository,
    redisClient,
    logger = defaultLogger,
    isProduction = () => process.env.NODE_ENV === "production",
    getRefreshSecret = () => process.env.REFRESH_TOKEN_SECRET,
    tokenService = { ...defaultTokens, ...defaultHash },
  }) {
    this.userRepository = userRepository;
    this.redisClient = redisClient;
    this.logger = logger;
    this.isProduction =
      typeof isProduction === "function"
        ? isProduction
        : () => Boolean(isProduction);
    this.getRefreshSecret =
      typeof getRefreshSecret === "function"
        ? getRefreshSecret
        : () => getRefreshSecret;
    this.tokenService = tokenService;
  }

  issueTokenPair(email, userId) {
    const accessToken = this.tokenService.generateAccessToken(email, userId);
    const refreshToken = this.tokenService.generateRefreshToken(email, userId);
    return {
      accessToken,
      refreshToken,
      refreshTokenHash: this.tokenService.hashToken(refreshToken),
    };
  }

  async revokeAccessToken({ userId, accessToken }) {
    const decoded =
      typeof this.tokenService.decodeToken === "function"
        ? this.tokenService.decodeToken(accessToken)
        : defaultTokens.decodeToken(accessToken);
    const exp = decoded?.exp;
    if (!exp) {
      return;
    }

    if (!this.redisClient?.isOpen) {
      if (this.isProduction()) {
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
      return;
    }

    const ttl = exp - Math.floor(Date.now() / 1000);
    if (ttl > 0) {
      await this.redisClient.setEx(`bl_${accessToken}`, ttl, "blacklisted");
    }
  }

  async clearRefreshTokenIfMatching(userId, refreshTokenFromCookie) {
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
  }

  async refreshToken(tokenFromCookie) {
    if (!tokenFromCookie) {
      throw new UnauthorizedError("Refresh token required");
    }

    let decoded;
    try {
      const verify =
        typeof this.tokenService.verifyRefreshToken === "function"
          ? this.tokenService.verifyRefreshToken
          : defaultTokens.verifyRefreshToken;
      decoded = verify(tokenFromCookie, this.getRefreshSecret());
    } catch (err) {
      this.logger.warn(
        { reason: err.name },
        "Refresh token verification failed",
      );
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

    const { accessToken, refreshToken, refreshTokenHash } = this.issueTokenPair(
      user.email,
      user.userId,
    );
    await user.update({ refreshToken: refreshTokenHash });

    return { accessToken, refreshToken };
  }
}

module.exports = AuthTokenService;
