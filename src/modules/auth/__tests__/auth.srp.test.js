const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const AuthTokenService = require("../token.service");
const EmailConfirmationService = require("../emailConfirmation.service");
const PasswordResetService = require("../passwordReset.service");
const {
  buildWelcomeEmail,
  buildPasswordResetEmail,
} = require("../auth.emailBuilder");
const { hashToken } = require("../../../shared/utils/hash");
const { AppError } = require("../../../shared/errors");
const AUTH_EVENTS = require("../auth.events");

describe("Auth SRP collaborators", () => {
  it("buildWelcomeEmail and buildPasswordResetEmail build clean payloads", () => {
    const user = {
      firstName: "Ada",
      email: "ada@example.com",
    };

    const welcome = buildWelcomeEmail({
      user,
      hostUrl: "https://uriel.test",
      rawToken: "tok_123",
    });
    assert.equal(welcome.template, "welcome");
    assert.equal(welcome.to, "ada@example.com");
    assert.match(welcome.data.confirmationUrl, /confirm-email\?token=tok_123$/);

    const reset = buildPasswordResetEmail({
      user,
      hostUrl: "https://uriel.test",
      rawToken: "rst_456",
    });
    assert.equal(reset.template, "password");
    assert.match(reset.data.confirmationUrl, /new_password_form\.html\?token=rst_456$/);
  });

  it("EmailConfirmationService verifies token and clears confirmation fields", async () => {
    const userRecord = {
      isVerified: false,
      confirmationCode: hashToken("valid-tok"),
      confirmationExpires: new Date(Date.now() + 60_000),
      async save() {},
    };
    const service = new EmailConfirmationService({
      userRepository: {
        findByValidConfirmationToken: async (hashed) =>
          hashed === userRecord.confirmationCode ? userRecord : null,
      },
    });

    await assert.rejects(() => service.confirmEmail(""), AppError);
    await service.confirmEmail("valid-tok");
    assert.equal(userRecord.isVerified, true);
    assert.equal(userRecord.confirmationCode, null);
    assert.equal(userRecord.confirmationExpires, null);
  });

  it("PasswordResetService confirms reset, hashes new password, clears refresh token, and emits event", async () => {
    const emitted = [];
    const userRecord = {
      userId: "u_1",
      password: "old",
      refreshToken: "stored",
      resetPasswordCode: hashToken("rst-tok"),
      async save() {},
    };
    const service = new PasswordResetService({
      userRepository: {
        findByValidResetToken: async (hashed) =>
          hashed === userRecord.resetPasswordCode ? userRecord : null,
      },
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
      passwordHasher: { hash: async (pw) => `hashed:${pw}` },
    });

    await service.confirmPasswordReset({
      token: "rst-tok",
      password: "NewStrongPassword123",
    });

    assert.equal(userRecord.password, "hashed:NewStrongPassword123");
    assert.equal(userRecord.resetPasswordCode, null);
    assert.equal(userRecord.refreshToken, null);
    assert.equal(emitted[0].event, AUTH_EVENTS.PASSWORD_RESET_COMPLETED);
  });

  it("AuthTokenService revokes access tokens in Redis with positive TTL", async () => {
    const stored = new Map();
    const service = new AuthTokenService({
      userRepository: { findById: async () => null },
      redisClient: {
        isOpen: true,
        setEx: async (k, ttl, v) => stored.set(k, { ttl, v }),
      },
      isProduction: () => true,
      tokenService: {
        decodeToken: () => ({ exp: Math.floor(Date.now() / 1000) + 120 }),
      },
    });

    await service.revokeAccessToken({ userId: "u_1", accessToken: "jwt_1" });
    assert.ok(stored.has("bl_jwt_1"));
    assert.ok(stored.get("bl_jwt_1").ttl > 0);
  });
});
