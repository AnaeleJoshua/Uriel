const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

process.env.NODE_ENV = "test";
process.env.ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "test-access-secret-key-12345";
process.env.REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || "test-refresh-secret-key-67890";

// Stub modelInit before requiring app/logoutController so tests need no live Postgres
const db = require("../../models");
const mockSequelize = {
  transaction: async () => ({
    commit: async () => {},
    rollback: async () => {},
  }),
  authenticate: async () => {},
};
const modelInitPath = require.resolve("../../src/models/modelInit");
if (!require.cache[modelInitPath]) {
  require.cache[modelInitPath] = {
    id: modelInitPath,
    filename: modelInitPath,
    loaded: true,
    exports: Promise.resolve({ sequelize: mockSequelize, models: db }),
  };
}

// Import middleware & logoutController BEFORE calling initRedis(),
// matching real application startup order.
const isAuthenticated = require("../../src/shared/middleware/IsAuthenticatedMiddleware");
const errorHandler = require("../../src/shared/middleware/errorHandler");
const createAuthModule = require("../../src/modules/auth");
const redisClient = require("../../src/config/redisClient");
const { getRedis, initRedis, closeRedis } = require("../../src/config/redis");
const { generateAccessToken } = require("../../src/utils/utility");
const { createApp } = require("../../app");

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    clearedCookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    clearCookie(name, opts) {
      this.clearedCookies.push({ name, opts });
      return this;
    },
  };
}

describe("Redis shared client & token blacklist enforcement", () => {
  const originalEnv = process.env.NODE_ENV;
  const originalConnect = redisClient.connect;
  const originalQuit = redisClient.quit;
  const originalGet = redisClient.get;
  const originalSetEx = redisClient.setEx;
  const originalIsOpenDescriptor = Object.getOwnPropertyDescriptor(
    redisClient,
    "isOpen",
  );
  const originalFindByPk = db.User.findByPk;

  afterEach(async () => {
    process.env.NODE_ENV = originalEnv;
    redisClient.connect = originalConnect;
    redisClient.quit = originalQuit;
    redisClient.get = originalGet;
    redisClient.setEx = originalSetEx;
    if (originalIsOpenDescriptor) {
      Object.defineProperty(redisClient, "isOpen", originalIsOpenDescriptor);
    } else {
      delete redisClient.isOpen;
    }
    db.User.findByPk = originalFindByPk;
  });

  it("getRedis(), initRedis(), and redisClient.js share the exact same client instance", async () => {
    const clientFromGet = getRedis();
    assert.strictEqual(redisClient, clientFromGet);

    let open = false;
    let connectCalls = 0;
    Object.defineProperty(redisClient, "isOpen", {
      configurable: true,
      get: () => open,
    });
    redisClient.connect = async () => {
      connectCalls += 1;
      open = true;
      return redisClient;
    };
    redisClient.quit = async () => {
      open = false;
    };

    const clientFromInit = await initRedis();
    assert.strictEqual(clientFromInit, redisClient);
    assert.strictEqual(getRedis(), redisClient);
    assert.equal(connectCalls, 1);

    await closeRedis();
    assert.strictEqual(getRedis(), redisClient);
  });

  it("fails closed (503) in production when Redis is disconnected or errors", async () => {
    process.env.NODE_ENV = "production";
    const token = generateAccessToken("prod@example.com", "user_prod");

    Object.defineProperty(redisClient, "isOpen", {
      configurable: true,
      get: () => false,
    });

    const resDisconnected = createMockRes();
    let nextCalled = false;
    await isAuthenticated.check(
      { headers: { authorization: `Bearer ${token}` }, path: "/users/user_prod" },
      resDisconnected,
      () => {
        nextCalled = true;
      },
    );
    assert.equal(nextCalled, false);
    assert.equal(resDisconnected.statusCode, 503);
    assert.equal(resDisconnected.body.status, "error");

    // Also when Redis is open but GET throws
    Object.defineProperty(redisClient, "isOpen", {
      configurable: true,
      get: () => true,
    });
    redisClient.get = async () => {
      throw new Error("ECONNRESET");
    };

    const resError = createMockRes();
    await isAuthenticated.check(
      { headers: { authorization: `Bearer ${token}` }, path: "/users/user_prod" },
      resError,
      () => {
        nextCalled = true;
      },
    );
    assert.equal(nextCalled, false);
    assert.equal(resError.statusCode, 503);
    assert.equal(resError.body.status, "error");

    // Logout in production also fails closed (503) if Redis is disconnected
    Object.defineProperty(redisClient, "isOpen", {
      configurable: true,
      get: () => false,
    });
    const authModule = createAuthModule({
      userRepository: { findById: async () => null },
      models: db,
      sequelize: mockSequelize,
      redisClient,
    });
    const reqLogout = {
      method: "POST",
      path: "/api/v1/auth/logout",
      user: { userId: "user_prod", accessToken: token },
      cookies: {},
    };
    const resLogout = createMockRes();
    await new Promise((resolve) => {
      authModule.controller.logout(reqLogout, resLogout, (err) => {
        if (err) errorHandler(err, reqLogout, resLogout, () => {});
        resolve();
      });
    });
    assert.equal(resLogout.statusCode, 503);
  });

  it("enforces logout token blacklisting through the same Redis client used by auth middleware", async () => {
    const store = new Map();
    let open = false;

    Object.defineProperty(redisClient, "isOpen", {
      configurable: true,
      get: () => open,
    });
    redisClient.connect = async () => {
      open = true;
      return redisClient;
    };
    redisClient.setEx = async (key, _ttl, value) => {
      store.set(key, value);
      return "OK";
    };
    redisClient.get = async (key) => store.get(key) ?? null;

    // Simulate app startup calling initRedis() after middleware/controllers imported redisClient
    await initRedis();
    assert.equal(redisClient.isOpen, true);

    db.User.findByPk = async () => ({
      refreshToken: null,
      save: async () => {},
    });

    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1`;

    try {
      const token = generateAccessToken("alice@example.com", "user_alice");
      const authHeaders = { Authorization: `Bearer ${token}` };

      // Before logout: token is accepted by IsAuthenticatedMiddleware (ownership check returns 403)
      const beforeRes = await fetch(`${baseUrl}/users/user_b`, {
        headers: authHeaders,
      });
      assert.equal(beforeRes.status, 403);

      // Logout: blacklists token via shared redisClient
      const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
        method: "POST",
        headers: authHeaders,
      });
      assert.equal(logoutRes.status, 200);
      assert.equal(store.get(`bl_${token}`), "blacklisted");

      // After logout: same token is rejected with 401 by IsAuthenticatedMiddleware
      const afterRes = await fetch(`${baseUrl}/users/user_b`, {
        headers: authHeaders,
      });
      const afterBody = await afterRes.json();
      assert.equal(afterRes.status, 401);
      assert.match(afterBody.message, /revoked/i);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
