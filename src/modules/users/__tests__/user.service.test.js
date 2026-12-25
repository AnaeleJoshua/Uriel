const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const UserService = require("../user.service");
const USER_EVENTS = require("../user.events");
const { AppError, NotFoundError } = require("../../../shared/errors");

function createMockSequelize(txOverrides = {}) {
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
    ...txOverrides,
  };

  return {
    tx,
    async transaction() {
      return tx;
    },
  };
}

describe("UserService (src/modules/users)", () => {
  it("getProfile returns user and organisations without starting a transaction", async () => {
    let txCalled = false;
    const service = new UserService({
      userRepository: {
        findProfileById: async (id) => ({
          userId: id,
          firstName: "Ada",
          lastName: "Lovelace",
          email: "ada@example.com",
          phone: "123456",
          displayImage: null,
          isVerified: true,
        }),
      },
      organisationRepository: {
        findAllForUser: async () => [{ orgId: "org_1", orgName: "Analytical" }],
      },
      sequelize: {
        transaction: async () => {
          txCalled = true;
        },
      },
    });

    const profile = await service.getProfile("user_1");
    assert.equal(txCalled, false);
    assert.equal(profile.userId, "user_1");
    assert.equal(profile.organisations.length, 1);
  });

  it("getProfile throws NotFoundError when user does not exist", async () => {
    const service = new UserService({
      userRepository: { findProfileById: async () => null },
    });

    await assert.rejects(() => service.getProfile("missing"), NotFoundError);
  });

  it("updateProfile allowlists fields, updates repository, and emits event", async () => {
    let updatedPayload = null;
    const emitted = [];
    const service = new UserService({
      userRepository: {
        updateProfile: async (id, updates) => {
          updatedPayload = { id, updates };
          return 1;
        },
      },
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    await service.updateProfile("user_1", {
      firstName: "Grace",
      role: "owner", // should be stripped
    });

    assert.deepEqual(updatedPayload, {
      id: "user_1",
      updates: { firstName: "Grace" },
    });
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, USER_EVENTS.PROFILE_UPDATED);
  });

  it("updateProfile throws 400 AppError when no permitted fields provided", async () => {
    const service = new UserService({ userRepository: {} });
    await assert.rejects(
      () => service.updateProfile("user_1", { role: "admin" }),
      (err) => err instanceof AppError && err.statusCode === 400,
    );
  });

  it("uploadAvatar commits new URL, cleans up old avatar post-commit, and emits event", async () => {
    const sequelize = createMockSequelize();
    const destroyed = [];
    const emitted = [];
    const userRecord = {
      userId: "user_1",
      displayImage: "https://res.cloudinary.com/demo/image/upload/v1/user_user_1/avatars/old_id.png",
      async save() {},
    };

    const service = new UserService({
      userRepository: { findById: async () => userRecord },
      sequelize,
      cloudinaryProvider: {
        destroy: async (publicId) => destroyed.push(publicId),
      },
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const url = await service.uploadAvatar("user_1", {
      path: "https://res.cloudinary.com/demo/image/upload/v2/user_user_1/avatars/new_id.png",
      filename: "user_user_1/avatars/new_id",
    });

    assert.equal(sequelize.tx.committed, true);
    assert.equal(url, userRecord.displayImage);
    assert.deepEqual(destroyed, ["user_user_1/avatars/old_id"]);
    assert.equal(emitted[0].event, USER_EVENTS.AVATAR_UPDATED);
  });

  it("getAvatar throws NotFoundError when displayImage is missing", async () => {
    const service = new UserService({
      userRepository: { findOne: async () => ({ displayImage: null }) },
    });

    await assert.rejects(() => service.getAvatar("user_1"), NotFoundError);
  });
});
