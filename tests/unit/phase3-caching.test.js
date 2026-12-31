const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

const { CacheManager } = require("../../src/infrastructure/cache/CacheManager");
const UserService = require("../../src/modules/users/user.service");
const USER_EVENTS = require("../../src/modules/users/user.events");
const {
  registerUserListeners,
} = require("../../src/modules/users/user.listeners");
const OrganisationService = require("../../src/modules/organisations/organisation.service");
const {
  registerOrganisationListeners,
} = require("../../src/modules/organisations/organisation.listeners");
const MembershipService = require("../../src/modules/memberships/membership.service");
const {
  registerMembershipListeners,
} = require("../../src/modules/memberships/membership.listeners");
const ProjectService = require("../../src/modules/projects/project.service");
const {
  registerProjectListeners,
} = require("../../src/modules/projects/project.listeners");

const noopLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createFakeCache() {
  const store = new Map();
  const fakeRedis = {
    isOpen: true,
    get: async (k) => (store.has(k) ? store.get(k) : null),
    set: async (k, v) => {
      store.set(k, v);
    },
    del: async (k) => {
      if (Array.isArray(k)) {
        for (const key of k) store.delete(key);
      } else {
        store.delete(k);
      }
    },
  };
  return {
    store,
    cache: new CacheManager({
      getClient: () => fakeRedis,
      logger: noopLogger,
    }),
  };
}

function createMockSequelize() {
  return {
    async transaction() {
      return {
        finished: false,
        async commit() {
          this.finished = true;
        },
        async rollback() {
          this.finished = true;
        },
      };
    },
  };
}

describe("Phase 3, Step 2: CacheManager & event-driven caching", () => {
  it("CacheManager.getOrSet populates cache on miss and skips fetcher on hit", async () => {
    const { cache } = createFakeCache();
    let calls = 0;

    const first = await cache.getOrSet(
      "item:1",
      async () => {
        calls += 1;
        return { id: "1" };
      },
      120,
    );
    const second = await cache.getOrSet(
      "item:1",
      async () => {
        calls += 1;
        return { id: "2" };
      },
      120,
    );

    assert.deepEqual(first, { id: "1" });
    assert.deepEqual(second, { id: "1" });
    assert.equal(calls, 1);
  });

  it("CacheManager no-ops gracefully when Redis client is closed", async () => {
    let calls = 0;
    const closedRedis = {
      isOpen: false,
      get: async () => {
        calls += 1;
        throw new Error("should not be called");
      },
      set: async () => {
        calls += 1;
        throw new Error("should not be called");
      },
      del: async () => {
        calls += 1;
        throw new Error("should not be called");
      },
    };
    const cache = new CacheManager({
      getClient: () => closedRedis,
      logger: noopLogger,
    });

    assert.equal(await cache.get("k"), null);
    await cache.set("k", { a: 1 }, 60);
    await cache.del("k");
    assert.equal(
      await cache.getOrSet("k", async () => "fresh", 60),
      "fresh",
    );
    assert.equal(calls, 0);
  });

  it("caches UserService profile/avatar and invalidates on user events", async () => {
    const { cache, store } = createFakeCache();
    const eventBus = new EventEmitter();
    registerUserListeners({ eventBus, cache, logger: noopLogger });

    let profileReads = 0;
    let avatarReads = 0;
    const service = new UserService({
      userRepository: {
        findProfileById: async (userId) => {
          profileReads += 1;
          return {
            userId,
            firstName: "Ada",
            lastName: "Lovelace",
            email: "ada@example.com",
            phone: null,
            displayImage: "https://cdn.test/a.png",
            isVerified: true,
          };
        },
        findOne: async () => {
          avatarReads += 1;
          return { displayImage: "https://cdn.test/a.png" };
        },
        updateProfile: async () => 1,
      },
      organisationRepository: { findAllForUser: async () => [] },
      sequelize: createMockSequelize(),
      eventBus,
      cache,
    });

    await service.getProfile("u1");
    await service.getProfile("u1");
    await service.getAvatar("u1");
    await service.getAvatar("u1");
    assert.equal(profileReads, 1);
    assert.equal(avatarReads, 1);
    assert.equal(store.has("user:u1"), true);
    assert.equal(store.has("user:u1:avatar"), true);

    await service.updateProfile("u1", { firstName: "Augusta" });
    await new Promise((r) => setImmediate(r));
    assert.equal(store.has("user:u1"), false);
    assert.equal(store.has("user:u1:avatar"), true);

    eventBus.emit(USER_EVENTS.AVATAR_UPDATED, { userId: "u1" });
    await new Promise((r) => setImmediate(r));
    assert.equal(store.has("user:u1:avatar"), false);
  });

  it("caches OrganisationService reads and invalidates user org caches on create", async () => {
    const { cache, store } = createFakeCache();
    const eventBus = new EventEmitter();
    registerOrganisationListeners({ eventBus, cache, logger: noopLogger });

    let orgReads = 0;
    let listReads = 0;
    const service = new OrganisationService({
      organisationRepository: {
        findByOrgId: async (orgId) => {
          orgReads += 1;
          return { orgId, orgName: "Acme", description: "Desc", ownerId: "u1" };
        },
        findAllForUser: async () => {
          listReads += 1;
          return [
            { orgId: "o1", orgName: "Acme", description: "Desc", createdBy: "Ada" },
          ];
        },
        create: async (data) => ({ orgId: "o2", ...data }),
      },
      membershipRepository: { addMember: async () => {} },
      userRepository: {
        findOne: async () => ({ userId: "u1", firstName: "Ada", lastName: "Lovelace" }),
      },
      sequelize: createMockSequelize(),
      eventBus,
      cache,
    });

    await cache.set("user:u1", { userId: "u1" }, 300);
    await service.getOrganisationById("o1");
    await service.getOrganisationById("o1");
    await service.getAllOrganisations("u1");
    await service.getAllOrganisations("u1");
    assert.equal(orgReads, 1);
    assert.equal(listReads, 1);

    await service.createOrganisation("u1", {
      orgName: "Beta",
      description: "New org",
    });
    await new Promise((r) => setImmediate(r));
    assert.equal(store.has("user:u1:organisations"), false);
    assert.equal(store.has("user:u1"), false);
  });

  it("caches MembershipService org users and invalidates member/user keys on change", async () => {
    const { cache, store } = createFakeCache();
    const eventBus = new EventEmitter();
    registerMembershipListeners({ eventBus, cache, logger: noopLogger });

    let memberReads = 0;
    const service = new MembershipService({
      membershipRepository: {
        listOrganisationUsers: async () => {
          memberReads += 1;
          return [
            { userId: "u1", firstName: "Ada", lastName: "Lovelace", email: "a@b.com" },
          ];
        },
        findMembership: async () => null,
        addMember: async () => {},
      },
      organisationRepository: { findByOrgId: async () => ({ orgId: "o1" }) },
      userRepository: { findOne: async () => ({ userId: "u2" }) },
      sequelize: createMockSequelize(),
      eventBus,
      cache,
    });

    await cache.set("user:u2:permissions", ["user"], 300);
    await cache.set("user:u2:organisations", [], 300);
    await cache.set("user:u2", { userId: "u2" }, 300);
    await service.getOrganisationUsers("o1");
    await service.getOrganisationUsers("o1");
    assert.equal(memberReads, 1);

    await service.addUser("o1", "u2");
    await new Promise((r) => setImmediate(r));
    assert.equal(store.has("org:o1:members"), false);
    assert.equal(store.has("user:u2:permissions"), false);
    assert.equal(store.has("user:u2:organisations"), false);
    assert.equal(store.has("user:u2"), false);
  });

  it("caches ProjectService reads and invalidates active/archived/item keys on mutation", async () => {
    const { cache, store } = createFakeCache();
    const eventBus = new EventEmitter();
    registerProjectListeners({ eventBus, cache, logger: noopLogger });

    let byIdReads = 0;
    let activeReads = 0;
    const service = new ProjectService({
      projectRepository: {
        findById: async (projectId) => {
          byIdReads += 1;
          return { projectId, name: "Core", organisationId: "o1" };
        },
        findAll: async () => {
          activeReads += 1;
          return [{ projectId: "p1", name: "Core" }];
        },
        archive: async (projectId) => ({
          projectId,
          organisationId: "o1",
          isArchived: true,
        }),
      },
      projectMemberRepository: { create: async () => {} },
      sequelize: createMockSequelize(),
      eventBus,
      cache,
    });

    await cache.set("org:o1:projects", [], 300);
    await service.getProjectById("p1");
    await service.getProjectById("p1");
    await service.getAllProjects();
    await service.getAllProjects();
    assert.equal(byIdReads, 1);
    assert.equal(activeReads, 1);

    await service.archiveProject("p1");
    await new Promise((r) => setImmediate(r));
    assert.equal(store.has("project:p1"), false);
    assert.equal(store.has("org:o1:projects"), false);
    assert.equal(store.has("projects:active"), false);
    assert.equal(store.has("projects:archived"), false);
  });
});
