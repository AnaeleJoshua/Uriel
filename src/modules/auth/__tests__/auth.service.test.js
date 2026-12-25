const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "unit-access-secret-123456";
process.env.REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || "unit-refresh-secret-654321";

const AuthService = require("../auth.service");
const AUTH_EVENTS = require("../auth.events");
const {
  encryptPassword,
  generateRefreshToken,
  hashToken,
} = require("../../../utils/utility");
const { AppError, UnauthorizedError } = require("../../../shared/errors");

function createMockSequelize() {
  const tx = {
    finished: false,
    committed: false,
    rolledBack: false,
    async commit() {
      this.committed = true;
      this.finished = true;
    },
    async rollback() {
      this.rolledBack = true;
      this.finished = true;
    },
  };
  return {
    tx,
    async transaction() {
      return tx;
    },
  };
}

describe("AuthService (src/modules/auth)", () => {
  it("register creates user, default org, membership, and emits event post-commit", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];
    const createdUser = {
      userId: "u_1",
      email: "ada@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
      phone: null,
      async update(fields) {
        Object.assign(this, fields);
      },
    };

    const service = new AuthService({
      userRepository: {
        findByEmail: async () => null,
        create: async () => createdUser,
      },
      organisationRepository: {
        create: async (data) => data,
      },
      membershipRepository: {
        addMember: async (data) => data,
      },
      sequelize,
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const result = await service.register(
      {
        email: "  ADA@example.com ",
        password: "Password123!",
        firstName: "Ada",
        lastName: "Lovelace",
      },
      "http://localhost:4000",
    );

    assert.equal(sequelize.tx.committed, true);
    assert.ok(result.accessToken);
    assert.ok(result.refreshToken);
    assert.equal(result.user.email, "ada@example.com");
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, AUTH_EVENTS.USER_REGISTERED);
  });

  it("register throws 409 when user already exists", async () => {
    const sequelize = createMockSequelize();
    const service = new AuthService({
      userRepository: { findByEmail: async () => ({ userId: "existing" }) },
      organisationRepository: { create: async () => ({}) },
      membershipRepository: { addMember: async () => ({}) },
      sequelize,
    });

    await assert.rejects(
      () =>
        service.register(
          {
            email: "ada@example.com",
            password: "Password123!",
            firstName: "Ada",
            lastName: "Lovelace",
          },
          "http://localhost:4000",
        ),
      (err) => err instanceof AppError && err.statusCode === 409,
    );
    assert.equal(sequelize.tx.rolledBack, true);
  });

  it("login returns tokens on valid credentials and 401 on invalid credentials", async () => {
    const passwordHash = await encryptPassword("SecretPass123!");
    const userRecord = {
      userId: "u_1",
      email: "ada@example.com",
      password: passwordHash,
      firstName: "Ada",
      lastName: "Lovelace",
      phone: null,
      refreshToken: null,
      async save() {},
    };

    const service = new AuthService({
      userRepository: {
        findByEmail: async (email) =>
          email === "ada@example.com" ? userRecord : null,
      },
    });

    const ok = await service.login({
      email: "ada@example.com",
      password: "SecretPass123!",
    });
    assert.ok(ok.accessToken);
    assert.ok(ok.refreshToken);
    assert.equal(userRecord.refreshToken, hashToken(ok.refreshToken));

    await assert.rejects(
      () => service.login({ email: "ada@example.com", password: "wrong" }),
      UnauthorizedError,
    );
    await assert.rejects(
      () => service.login({ email: "missing@example.com", password: "wrong" }),
      UnauthorizedError,
    );
  });

  it("refreshToken rotates token and revokes stored token on reuse", async () => {
    const validToken = generateRefreshToken("ada@example.com", "u_1");
    const reusedToken = jwt.sign(
      { email: "ada@example.com", userId: "u_1", type: "refresh", jti: "stale" },
      process.env.REFRESH_TOKEN_SECRET,
      { expiresIn: "7d" },
    );
    const userRecord = {
      userId: "u_1",
      email: "ada@example.com",
      refreshToken: hashToken(validToken),
      async update(fields) {
        Object.assign(this, fields);
      },
    };

    const service = new AuthService({
      userRepository: { findById: async () => userRecord },
    });

    const rotated = await service.refreshToken(validToken);
    assert.ok(rotated.accessToken);
    assert.ok(rotated.refreshToken);
    assert.equal(userRecord.refreshToken, hashToken(rotated.refreshToken));

    // Reusing old token should fail with UnauthorizedError and revoke stored token
    await assert.rejects(
      () => service.refreshToken(reusedToken),
      UnauthorizedError,
    );
    assert.equal(userRecord.refreshToken, null);
  });

  it("requestPasswordReset emits event for existing user and succeeds silently for missing user", async () => {
    const emitted = [];
    const userRecord = {
      userId: "u_1",
      email: "ada@example.com",
      firstName: "Ada",
      async save() {},
    };

    const service = new AuthService({
      userRepository: {
        findByEmail: async (email) =>
          email === "ada@example.com" ? userRecord : null,
      },
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    await service.requestPasswordReset("missing@example.com", "http://localhost");
    assert.equal(emitted.length, 0);

    await service.requestPasswordReset("ada@example.com", "http://localhost");
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, AUTH_EVENTS.PASSWORD_RESET_REQUESTED);
  });
});
