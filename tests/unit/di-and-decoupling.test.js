const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { PassThrough } = require("node:stream");

const { CacheManager } = require("../../src/infrastructure/cache/CacheManager");
const {
  CloudinaryProvider,
} = require("../../src/infrastructure/storage/CloudinaryProvider");
const ProjectService = require("../../src/modules/projects/project.service");
const PROJECT_EVENTS = require("../../src/modules/projects/project.events");

const noopLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

describe("Infrastructure & module DI factories", () => {
  it("CacheManager operates with an injected Redis client accessor", async () => {
    const store = new Map();
    const fakeRedis = {
      get: async (k) => store.get(k) ?? null,
      set: async (k, v) => {
        store.set(k, v);
      },
      del: async (k) => {
        store.delete(k);
      },
    };
    const cache = new CacheManager({
      getClient: () => fakeRedis,
      logger: noopLogger,
    });

    await cache.set("user:1", { name: "Ada" }, 60);
    assert.deepEqual(await cache.get("user:1"), { name: "Ada" });
    await cache.del("user:1");
    assert.equal(await cache.get("user:1"), null);
  });

  it("CloudinaryProvider uploads and destroys via an injected client", async () => {
    const destroyed = [];
    const fakeClient = {
      uploader: {
        upload_stream: (opts, cb) => {
          const stream = new PassThrough();
          stream.on("finish", () => {
            cb(null, {
              secure_url: "https://cdn.test/avatar.png",
              public_id: `${opts.folder}/${opts.public_id}`,
            });
          });
          return stream;
        },
        destroy: async (publicId) => {
          destroyed.push(publicId);
          return { result: "ok" };
        },
      },
    };

    const provider = new CloudinaryProvider({ client: fakeClient });
    const res = await provider.uploadBuffer(Buffer.from("img"), {
      folder: "f",
      public_id: "p1",
    });
    assert.equal(res.secure_url, "https://cdn.test/avatar.png");

    await provider.destroy("f/p1");
    assert.deepEqual(destroyed, ["f/p1"]);
  });

  it("ProjectService uses injected repositories, sequelize, and eventBus", async () => {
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
    const emitted = [];
    const members = [];

    const service = new ProjectService({
      projectRepository: {
        create: async (data) => ({ projectId: "proj_1", ...data }),
      },
      projectMemberRepository: {
        create: async (data) => members.push(data),
      },
      sequelize: { transaction: async () => tx },
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
    });

    const created = await service.createProject({
      name: "Core",
      ownerId: "user_1",
    });

    assert.equal(tx.committed, true);
    assert.equal(created.projectId, "proj_1");
    assert.deepEqual(members, [
      { projectId: "proj_1", userId: "user_1", role: "owner" },
    ]);
    assert.equal(emitted[0].event, PROJECT_EVENTS.CREATED);
  });
});
