const { createId } = require("@paralleldrive/cuid2");
const defaultTokens = require("../../shared/utils/tokens");
const defaultHash = require("../../shared/utils/hash");
const {
  AppError,
  NotFoundError,
  UnauthorizedError,
} = require("../../shared/errors");
const defaultLogger = require("../../config/logger");

const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Single responsibility: JWT access/refresh token issuance, rotation,
 * multi-device session management, verification, and revocation/blacklisting.
 */
class AuthTokenService {
  constructor({
    userRepository,
    refreshTokenRepository,
    redisClient,
    logger = defaultLogger,
    isProduction = () => process.env.NODE_ENV === "production",
    getRefreshSecret = () => process.env.REFRESH_TOKEN_SECRET,
    tokenService = { ...defaultTokens, ...defaultHash },
    idGenerator = createId,
    refreshTtlMs = DEFAULT_REFRESH_TTL_MS,
  }) {
    this.userRepository = userRepository;
    this.refreshTokenRepository = refreshTokenRepository;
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
    this.idGenerator = idGenerator;
    this.refreshTtlMs = refreshTtlMs;
  }

  usesMultiDeviceSessions() {
    return Boolean(this.refreshTokenRepository);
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

  async persistRefreshToken({
    userId,
    refreshTokenHash,
    familyId,
    deviceInfo = null,
    ipAddress = null,
    transaction,
  }) {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.refreshTtlMs);
    return this.refreshTokenRepository.createSession(
      {
        tokenId: this.idGenerator(),
        userId,
        token: refreshTokenHash,
        familyId: familyId || this.idGenerator(),
        deviceInfo: deviceInfo ? String(deviceInfo).slice(0, 255) : null,
        ipAddress: ipAddress ? String(ipAddress).slice(0, 64) : null,
        lastUsedAt: now,
        expiresAt,
      },
      transaction ? { transaction } : undefined,
    );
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
    if (this.refreshTokenRepository) {
      if (!refreshTokenFromCookie) {
        return;
      }
      const incomingHash = this.tokenService.hashToken(refreshTokenFromCookie);
      const record =
        await this.refreshTokenRepository.findByTokenHash(incomingHash);
      if (record && record.userId === userId) {
        if (record.familyId) {
          await this.refreshTokenRepository.revokeFamily(record.familyId);
        } else {
          await this.refreshTokenRepository.revokeById(record.tokenId, userId);
        }
      }
      return;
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
  }

  async listSessions(userId) {
    if (!this.refreshTokenRepository) {
      return [];
    }
    return this.refreshTokenRepository.listActiveSessionsForUser(userId);
  }

  async revokeSession(userId, sessionId) {
    if (!this.refreshTokenRepository) {
      throw new NotFoundError("Session not found");
    }
    const session = await this.refreshTokenRepository.findByIdForUser(
      sessionId,
      userId,
    );
    if (!session || session.revokedAt) {
      throw new NotFoundError("Session not found");
    }
    if (session.familyId) {
      await this.refreshTokenRepository.revokeFamily(session.familyId);
    } else {
      await this.refreshTokenRepository.revokeById(sessionId, userId);
    }
    return true;
  }

  async revokeAllSessions(userId) {
    if (this.refreshTokenRepository) {
      await this.refreshTokenRepository.revokeAllForUser(userId);
    }
    if (this.userRepository) {
      const user = await this.userRepository.findById(userId);
      if (user && user.refreshToken) {
        user.refreshToken = null;
        await user.save();
      }
    }
    return true;
  }

  async cleanupExpiredSessions(now = new Date()) {
    if (!this.refreshTokenRepository) {
      return 0;
    }
    return this.refreshTokenRepository.deleteExpiredOrRevoked(now);
  }

  async refreshToken(tokenFromCookie, meta = {}) {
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

    const incomingHash = this.tokenService.hashToken(tokenFromCookie);

    if (this.refreshTokenRepository) {
      const record =
        await this.refreshTokenRepository.findByTokenHash(incomingHash);

      if (!record || record.userId !== decoded.userId) {
        throw new UnauthorizedError("Invalid or expired refresh token");
      }

      if (record.revokedAt) {
        this.logger.warn(
          { userId: record.userId, familyId: record.familyId },
          "Refresh token reuse detected; revoking token family",
        );
        if (record.familyId) {
          await this.refreshTokenRepository.revokeFamily(record.familyId);
        } else {
          await this.refreshTokenRepository.revokeAllForUser(record.userId);
        }
        throw new UnauthorizedError("Invalid or expired refresh token");
      }

      if (new Date(record.expiresAt) <= new Date()) {
        await this.refreshTokenRepository.revokeById(
          record.tokenId,
          record.userId,
        );
        throw new UnauthorizedError("Invalid or expired refresh token");
      }

      const user = await this.userRepository.findById(decoded.userId);
      if (!user) {
        throw new UnauthorizedError("Invalid or expired refresh token");
      }

      await this.refreshTokenRepository.revokeById(
        record.tokenId,
        record.userId,
      );

      const { accessToken, refreshToken, refreshTokenHash } =
        this.issueTokenPair(user.email, user.userId);

      await this.persistRefreshToken({
        userId: user.userId,
        refreshTokenHash,
        familyId: record.familyId || record.tokenId,
        deviceInfo: meta.deviceInfo ?? record.deviceInfo,
        ipAddress: meta.ipAddress ?? record.ipAddress,
      });

      return { accessToken, refreshToken };
    }

    const user = await this.userRepository.findById(decoded.userId);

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
