const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

process.env.ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "unit-access-secret-123456";
process.env.REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || "unit-refresh-secret-654321";

const RefreshTokenRepository = require("../refreshToken.repository");
const AuthTokenService = require("../token.service");
const PasswordResetService = require("../passwordReset.service");
const { hashToken } = require("../../../shared/utils/hash");
const { NotFoundError, UnauthorizedError } = require("../../../shared/errors");

function createInMemoryRefreshRepo() {
  const rows = [];
  let seq = 0;

  return {
    rows,
    async createSession(data) {
      const record = {
        tokenId: data.tokenId || `rt_${++seq}`,
        revokedAt: null,
        createdAt: new Date(),
        ...data,
      };
      rows.push(record);
      return record;
    },
    async findByTokenHash(tokenHash) {
      return rows.find((r) => r.token === tokenHash) || null;
    },
    async findByIdForUser(tokenId, userId) {
      return rows.find((r) => r.tokenId === tokenId && r.userId === userId) || null;
    },
    async listActiveSessionsForUser(userId, now = new Date()) {
      return rows
        .filter((r) => r.userId === userId && !r.revokedAt && r.expiresAt > now)
        .map(({ token, ...safe }) => safe);
    },
    async revokeById(tokenId, userId, revokedAt = new Date()) {
      const match = rows.find(
        (r) => r.tokenId === tokenId && r.userId === userId && !r.revokedAt,
      );
      if (!match) return 0;
      match.revokedAt = revokedAt;
      return 1;
    },
    async revokeFamily(familyId, revokedAt = new Date()) {
      let count = 0;
      for (const r of rows) {
        if (r.familyId === familyId && !r.revokedAt) {
          r.revokedAt = revokedAt;
          count += 1;
        }
      }
      return count;
    },
    async revokeAllForUser(userId, revokedAt = new Date()) {
      let count = 0;
      for (const r of rows) {
        if (r.userId === userId && !r.revokedAt) {
          r.revokedAt = revokedAt;
          count += 1;
        }
      }
      return count;
    },
    async deleteExpiredOrRevoked(now = new Date()) {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (rows[i].expiresAt <= now || rows[i].revokedAt) {
          rows.splice(i, 1);
        }
      }
      return before - rows.length;
    },
  };
}

describe("Phase 5B.1: RefreshTokenRepository & multi-device sessions", () => {
  it("RefreshTokenRepository restricts listActiveSessionsForUser to safe attributes", async () => {
    let capturedArgs = null;
    const repo = new RefreshTokenRepository({
      RefreshToken: {
        findAll: async (args) => {
          capturedArgs = args;
          return [];
        },
        update: async () => [1],
        destroy: async () => 2,
      },
    });

    await repo.listActiveSessionsForUser("u_1");
    assert.equal(capturedArgs.where.userId, "u_1");
    assert.equal(capturedArgs.where.revokedAt, null);
    assert.equal(capturedArgs.attributes.includes("token"), false);
    assert.equal(capturedArgs.attributes.includes("tokenId"), true);
    assert.equal(capturedArgs.attributes.includes("deviceInfo"), true);
    assert.equal(await repo.revokeFamily("fam_1"), 1);
    assert.equal(await repo.deleteExpiredOrRevoked(), 2);
  });

  it("supports independent multi-device sessions, rotation, and family reuse revocation", async () => {
    const repo = createInMemoryRefreshRepo();
    const user = {
      userId: "u_1",
      email: "ada@example.com",
      refreshToken: null,
      async save() {},
    };
    const tokenService = new AuthTokenService({
      userRepository: { findById: async () => user },
      refreshTokenRepository: repo,
    });

    // Device A and Device B log in independently
    const deviceA = tokenService.issueTokenPair(user.email, user.userId);
    await tokenService.persistRefreshToken({
      userId: user.userId,
      refreshTokenHash: deviceA.refreshTokenHash,
      deviceInfo: "Firefox macOS",
      ipAddress: "10.0.0.1",
    });

    const deviceB = tokenService.issueTokenPair(user.email, user.userId);
    await tokenService.persistRefreshToken({
      userId: user.userId,
      refreshTokenHash: deviceB.refreshTokenHash,
      deviceInfo: "Safari iOS",
      ipAddress: "10.0.0.2",
    });

    const active = await tokenService.listSessions("u_1");
    assert.equal(active.length, 2);
    assert.equal("token" in active[0], false);

    // Rotate Device A token
    const rotatedA = await tokenService.refreshToken(deviceA.refreshToken, {
      deviceInfo: "Firefox macOS",
    });
    assert.notEqual(rotatedA.refreshToken, deviceA.refreshToken);
    assert.equal((await tokenService.listSessions("u_1")).length, 2);

    // Reuse old Device A token -> revokes Device A's entire family, keeps Device B alive
    await assert.rejects(
      () => tokenService.refreshToken(deviceA.refreshToken),
      UnauthorizedError,
    );

    const remaining = await tokenService.listSessions("u_1");
    assert.equal(remaining.length, 1);
    assert.equal(remaining[0].deviceInfo, "Safari iOS");

    // Device A's rotated token is now also revoked because it shared the familyId
    await assert.rejects(
      () => tokenService.refreshToken(rotatedA.refreshToken),
      UnauthorizedError,
    );

    // Revoking unknown / other user's session throws NotFoundError
    await assert.rejects(
      () => tokenService.revokeSession("u_other", remaining[0].tokenId),
      NotFoundError,
    );

    // Revoke Device B explicitly
    await tokenService.revokeSession("u_1", remaining[0].tokenId);
    assert.equal((await tokenService.listSessions("u_1")).length, 0);

    // Cleanup removes revoked rows
    const deleted = await tokenService.cleanupExpiredSessions();
    assert.equal(deleted, 3);
  });

  it("PasswordResetService revokes all active refresh token sessions on reset", async () => {
    const repo = createInMemoryRefreshRepo();
    await repo.createSession({
      userId: "u_1",
      token: hashToken("tok_a"),
      familyId: "fam_a",
      expiresAt: new Date(Date.now() + 60_000),
    });
    const userRecord = {
      userId: "u_1",
      password: "old",
      resetPasswordCode: hashToken("reset_raw"),
      resetPasswordExpires: new Date(Date.now() + 60_000),
      refreshToken: "legacy",
      async save() {},
    };

    const service = new PasswordResetService({
      userRepository: { findByValidResetToken: async () => userRecord },
      refreshTokenRepository: repo,
    });

    await service.confirmPasswordReset({
      token: "reset_raw",
      password: "NewPassword123!",
    });

    assert.equal(userRecord.refreshToken, null);
    assert.equal(
      (await repo.listActiveSessionsForUser("u_1")).length,
      0,
    );
  });
});
