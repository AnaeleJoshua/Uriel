const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

process.env.NODE_ENV = "test";
process.env.ACCESS_TOKEN_SECRET = "test-access-secret-key-12345";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret-key-67890";

const SchemaValidationMiddleware = require("../../src/shared/middlewares/SchemaValidationMiddleware");
const errorHandler = require("../../src/shared/middlewares/errorHandler");
const { hasValidImageSignature } = require("../../src/shared/middlewares/uploadMiddleWare");
const {
  generateAccessToken,
  generateRefreshToken,
  hashToken,
  safeTokenEquals,
} = require("../../src/utils/utility");
const registerPayload = require("../../src/schemas/registerPayload");
const updateUserPayload = require("../../src/schemas/updateUserPayload");
const { ORG_ROLES } = require("../../src/shared/constants/roles");
const { getSequelize } = require("../../src/config/database");
const db = require("../../models");
const jwt = require("jsonwebtoken");

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("SEC-01: Sensitive data is not logged", () => {
  it("does not log DATABASE_URL, authHeader, bearer token, or refresh cookie", () => {
    const filesToCheck = [
      "src/config/db.js",
      "src/config/database.js",
      "src/shared/middlewares/IsAuthenticatedMiddleware.js",
      "src/auth/refreshController.js",
      "src/utils/emailConfirmation.js",
      "src/auth/passwordConfirmation.js",
      "src/utils/utility.js",
    ];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.join(__dirname, "../..", rel), "utf8");
      assert.doesNotMatch(content, /console\.log\([^)]*DATABASE_URL/i, `${rel} logs DATABASE_URL`);
      assert.doesNotMatch(content, /console\.log\([^)]*authHeader/i, `${rel} logs authHeader`);
      assert.doesNotMatch(content, /console\.log\([^)]*tokenFromCookie/i, `${rel} logs tokenFromCookie`);
      assert.doesNotMatch(content, /console\.log\([^)]*confirmationCode/i, `${rel} logs confirmationCode`);
      assert.doesNotMatch(content, /console\.log\([^)]*encryptPassword/i, `${rel} logs encryptPassword`);
    }
  });
});

describe("DB-01: Single shared Sequelize instance", () => {
  it("models/index.js uses the exact same instance as src/config/database.js", () => {
    assert.strictEqual(db.sequelize, getSequelize());
  });
});

describe("SEC-05: Canonical organisation role alignment", () => {
  it("UserOrganisation role enum matches ORG_ROLES constants", () => {
    const enumValues = db.UserOrganisation.rawAttributes.role.values;
    assert.deepEqual(enumValues, [ORG_ROLES.OWNER, ORG_ROLES.ADMIN, ORG_ROLES.USER]);
  });
});

describe("API-01/API-02/API-04: Schema validation middleware", () => {
  it("returns HTTP 400 for short passwords and protected extra fields", () => {
    const middleware = SchemaValidationMiddleware.verify(registerPayload);
    let nextCalled = false;
    const res = createMockRes();

    middleware(
      {
        body: {
          email: "user@example.com",
          password: "123",
          firstName: "Ada",
          lastName: "Lovelace",
          isVerified: true,
        },
      },
      res,
      () => {
        nextCalled = true;
      },
    );

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.status, "error");
    assert.ok(Array.isArray(res.body.errors));
  });

  it("allows valid registration payload through", () => {
    const middleware = SchemaValidationMiddleware.verify(registerPayload);
    let nextCalled = false;
    const res = createMockRes();

    middleware(
      {
        body: {
          email: "ada@example.com",
          password: "StrongPassword123",
          firstName: "Ada",
          lastName: "Lovelace",
        },
      },
      res,
      () => {
        nextCalled = true;
      },
    );

    assert.equal(nextCalled, true);
  });

  it("rejects protected fields in updateUserPayload", () => {
    const middleware = SchemaValidationMiddleware.verify(updateUserPayload);
    const res = createMockRes();

    middleware(
      { body: { role: "owner", password: "hackedpassword" } },
      res,
      () => assert.fail("next should not be called"),
    );

    assert.equal(res.statusCode, 400);
  });
});

describe("API-03: Centralized error handler sanitization", () => {
  it("hides internal error messages and stacks on 500 responses", () => {
    const res = createMockRes();
    const err = new Error("SELECT password FROM user_account WHERE secret='abc'");

    errorHandler(err, { method: "GET", path: "/api/v1/test" }, res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.status, "error");
    assert.equal(res.body.message, "Internal server error");
    assert.equal(res.body.stack, undefined);
  });

  it("returns 400 for malformed JSON syntax errors", () => {
    const res = createMockRes();
    const err = new SyntaxError("Unexpected token");
    err.status = 400;
    err.type = "entity.parse.failed";

    errorHandler(err, { method: "POST", path: "/api/v1/auth/login" }, res, () => {});

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.message, "Malformed JSON payload");
  });
});

describe("AUTH-01 & EXT-01: Token helpers and image signature verification", () => {
  it("tags access and refresh tokens with distinct types", () => {
    const access = jwt.verify(
      generateAccessToken("ada@example.com", "user_1"),
      process.env.ACCESS_TOKEN_SECRET,
    );
    const refresh = jwt.verify(
      generateRefreshToken("ada@example.com", "user_1"),
      process.env.REFRESH_TOKEN_SECRET,
    );
    assert.equal(access.type, "access");
    assert.equal(refresh.type, "refresh");
  });

  it("hashes tokens deterministically and compares safely", () => {
    const h1 = hashToken("sample-token-123");
    const h2 = hashToken("sample-token-123");
    const h3 = hashToken("other-token-456");
    assert.equal(safeTokenEquals(h1, h2), true);
    assert.equal(safeTokenEquals(h1, h3), false);
    assert.notEqual(h1, "sample-token-123");
  });

  it("accepts JPEG/PNG/WebP magic bytes and rejects spoofed buffers", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const webp = Buffer.from("RIFF1234WEBP");
    const spoofed = Buffer.from("<script>alert(1)</script>");

    assert.equal(hasValidImageSignature(jpeg), true);
    assert.equal(hasValidImageSignature(png), true);
    assert.equal(hasValidImageSignature(webp), true);
    assert.equal(hasValidImageSignature(spoofed), false);
    assert.equal(hasValidImageSignature(png, "image/png"), true);
    assert.equal(hasValidImageSignature(png, "image/jpeg"), false);
  });
});
