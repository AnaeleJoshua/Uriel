const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { Op } = require("sequelize");

const UserRepository = require("../user.repository");

describe("UserRepository (src/modules/users)", () => {
  it("findByEmail queries by email", async () => {
    let capturedWhere = null;
    const repo = new UserRepository({
      User: {
        findOne: async ({ where }) => {
          capturedWhere = where;
          return { userId: "u1", email: where.email };
        },
      },
    });

    const user = await repo.findByEmail("ada@example.com");
    assert.deepEqual(capturedWhere, { email: "ada@example.com" });
    assert.equal(user.userId, "u1");
  });

  it("findProfileById restricts attributes to safe profile fields", async () => {
    let capturedQuery = null;
    const repo = new UserRepository({
      User: {
        findOne: async (query) => {
          capturedQuery = query;
          return { userId: "u1", email: "ada@example.com" };
        },
      },
    });

    await repo.findProfileById("u1");
    assert.deepEqual(capturedQuery.where, { userId: "u1" });
    assert.ok(Array.isArray(capturedQuery.attributes));
    assert.equal(capturedQuery.attributes.includes("password"), false);
    assert.equal(capturedQuery.attributes.includes("refreshToken"), false);
  });

  it("updateProfile and updateAvatar delegate to model.update scoped by userId", async () => {
    const calls = [];
    const repo = new UserRepository({
      User: {
        update: async (values, opts) => {
          calls.push({ values, opts });
          return [1];
        },
      },
    });

    assert.equal(await repo.updateProfile("u1", { firstName: "Ada" }), 1);
    assert.equal(await repo.updateAvatar("u1", "https://cdn.test/a.png"), 1);

    assert.deepEqual(calls[0].values, { firstName: "Ada" });
    assert.deepEqual(calls[0].opts.where, { userId: "u1" });
    assert.deepEqual(calls[1].values, { displayImage: "https://cdn.test/a.png" });
    assert.deepEqual(calls[1].opts.where, { userId: "u1" });
  });

  it("findByValidResetToken and findByValidConfirmationToken filter by Op.gt expiry", async () => {
    const queries = [];
    const now = new Date("2027-01-01T00:00:00.000Z");
    const repo = new UserRepository({
      User: {
        findOne: async (query) => {
          queries.push(query);
          return { userId: "u1" };
        },
      },
    });

    await repo.findByValidResetToken("reset-hash", now);
    await repo.findByValidConfirmationToken("confirm-hash", now);

    assert.equal(queries[0].where.resetPasswordCode, "reset-hash");
    assert.equal(queries[0].where.resetPasswordExpires[Op.gt], now);
    assert.equal(queries[1].where.confirmationCode, "confirm-hash");
    assert.equal(queries[1].where.confirmationExpires[Op.gt], now);
  });
});
