const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");

const { createPresenceTracker } = require("../../src/socket/presence");
const registerOrganisationNamespace = require("../../src/socket/namespaces/organisation.ns");
const registerDirectMessageNamespace = require("../../src/socket/namespaces/directMessage.ns");
const registerProjectNamespace = require("../../src/socket/namespaces/project.ns");
const { registerProjectListeners } = require("../../src/modules/projects/project.listeners");
const PROJECT_EVENTS = require("../../src/modules/projects/project.events");

function createFakeRedis() {
  const hashes = new Map();
  const sets = new Map();
  return {
    isOpen: true,
    async hSet(key, field, value) {
      if (!hashes.has(key)) hashes.set(key, new Map());
      hashes.get(key).set(field, value);
    },
    async hGet(key, field) {
      return hashes.get(key)?.get(field) ?? null;
    },
    async hDel(key, field) {
      hashes.get(key)?.delete(field);
    },
    async sAdd(key, member) {
      if (!sets.has(key)) sets.set(key, new Set());
      sets.get(key).add(member);
    },
    async sRem(key, member) {
      sets.get(key)?.delete(member);
    },
    async sCard(key) {
      return sets.get(key)?.size || 0;
    },
    async expire() {},
    async del(key) {
      hashes.delete(key);
      sets.delete(key);
    },
  };
}

function createFakeNamespace() {
  const emitted = [];
  let onConnection = null;
  return {
    emitted,
    use() {},
    on(event, handler) {
      if (event === "connection") onConnection = handler;
    },
    to(room) {
      return {
        emit: (event, payload) => emitted.push({ room, event, payload }),
      };
    },
    connectSocket({ id, userId }) {
      const handlers = new Map();
      const socketEmitted = [];
      const joinedRooms = new Set();
      const socket = {
        id,
        user: { userId },
        joinedRooms,
        on(event, fn) {
          handlers.set(event, fn);
        },
        async join(room) {
          joinedRooms.add(room);
        },
        async leave(room) {
          joinedRooms.delete(room);
        },
        to(room) {
          return {
            emit: (event, payload) =>
              socketEmitted.push({ room, event, payload }),
          };
        },
        async trigger(event, payload, ack) {
          const fn = handlers.get(event);
          if (fn) await fn(payload, ack);
        },
        socketEmitted,
      };
      onConnection(socket);
      return socket;
    },
  };
}

describe("Phase 5A.3 & 5A.4: Multi-connection presence, DM hardening & project room sync", () => {
  it("tracks multiple active sockets per user before emitting presence:offline", async () => {
    const redis = createFakeRedis();
    const presence = createPresenceTracker({ getClient: () => redis });

    const r1 = await presence.setOnline("u_1", "sock_1");
    assert.equal(r1.wentOnline, true);
    assert.equal(r1.activeConnections, 1);

    const r2 = await presence.setOnline("u_1", "sock_2");
    assert.equal(r2.wentOnline, false);
    assert.equal(r2.activeConnections, 2);

    const off1 = await presence.setOffline("u_1", "sock_1");
    assert.equal(off1.wentOffline, false);
    assert.equal(off1.activeConnections, 1);
    assert.equal(await presence.isOnline("u_1"), true);

    const off2 = await presence.setOffline("u_1", "sock_2");
    assert.equal(off2.wentOffline, true);
    assert.equal(off2.activeConnections, 0);
    assert.equal(await presence.isOnline("u_1"), false);
  });

  it("/org namespace only broadcasts presence:offline when last tab disconnects", async () => {
    const redis = createFakeRedis();
    const presence = createPresenceTracker({ getClient: () => redis });
    const orgNs = createFakeNamespace();
    registerOrganisationNamespace(
      { of: () => orgNs },
      { presence, membershipRepository: { findMembership: async () => ({ role: "user" }) } },
    );

    const tab1 = orgNs.connectSocket({ id: "t1", userId: "u_1" });
    const tab2 = orgNs.connectSocket({ id: "t2", userId: "u_1" });

    await tab1.trigger("join:org", { orgId: "org_1" }, () => {});
    await tab2.trigger("join:org", { orgId: "org_1" }, () => {});

    assert.equal(
      tab1.socketEmitted.filter((e) => e.event === "presence:online").length,
      1,
    );
    assert.equal(
      tab2.socketEmitted.filter((e) => e.event === "presence:online").length,
      0,
    );

    await tab1.trigger("disconnect");
    assert.equal(
      tab1.socketEmitted.filter((e) => e.event === "presence:offline").length,
      0,
    );

    await tab2.trigger("disconnect");
    assert.equal(
      tab2.socketEmitted.filter((e) => e.event === "presence:offline").length,
      1,
    );
  });

  it("/dm namespace enforces recipient existence, shared org, length cap, and rate limit", async () => {
    const dmNs = createFakeNamespace();
    registerDirectMessageNamespace(
      { of: () => dmNs },
      {
        userRepository: {
          findOne: async ({ userId }) =>
            userId === "u_missing" ? null : { userId },
        },
        membershipRepository: {
          shareOrganisation: async (a, b) =>
            (a === "u_1" && b === "u_2") || (a === "u_2" && b === "u_1"),
        },
        maxMessageLength: 20,
        rateLimitMax: 2,
        rateLimitWindowMs: 10_000,
      },
    );

    const socket = dmNs.connectSocket({ id: "dm_1", userId: "u_1" });

    let ack = null;
    await socket.trigger("join:dm", { recipientId: "u_missing" }, (res) => {
      ack = res;
    });
    assert.equal(ack.ok, false);
    assert.match(ack.error, /not found/i);

    await socket.trigger("join:dm", { recipientId: "u_other_org" }, (res) => {
      ack = res;
    });
    assert.equal(ack.ok, false);
    assert.match(ack.error, /shared organisation/i);

    await socket.trigger("join:dm", { recipientId: "u_2" }, (res) => {
      ack = res;
    });
    assert.equal(ack.ok, true);

    await socket.trigger(
      "message:send",
      { recipientId: "u_2", content: "x".repeat(21) },
      (res) => {
        ack = res;
      },
    );
    assert.equal(ack.ok, false);
    assert.match(ack.error, /maximum length/i);

    for (let i = 0; i < 2; i += 1) {
      await socket.trigger(
        "message:send",
        { recipientId: "u_2", content: `msg ${i}` },
        (res) => {
          ack = res;
        },
      );
      assert.equal(ack.ok, true);
    }

    await socket.trigger(
      "message:send",
      { recipientId: "u_2", content: "blocked" },
      (res) => {
        ack = res;
      },
    );
    assert.equal(ack.ok, false);
    assert.match(ack.error, /rate limit/i);
  });

  it("/project allows org admin and project.listeners evicts removed members", async () => {
    const projectNs = createFakeNamespace();
    registerProjectNamespace(
      { of: () => projectNs },
      {
        projectMemberRepository: {
          findOne: async ({ userId }) =>
            userId === "u_pm" ? { userId, isActive: true } : null,
        },
        projectRepository: {
          findById: async () => ({ projectId: "proj_1", organisationId: "org_1" }),
        },
        membershipRepository: {
          findMembership: async (userId) =>
            userId === "u_admin" ? { userId, orgId: "org_1", role: "admin" } : null,
        },
      },
    );

    const outsiderSock = projectNs.connectSocket({ id: "s1", userId: "u_out" });
    let ack = null;
    await outsiderSock.trigger("join:project", { projectId: "proj_1" }, (r) => {
      ack = r;
    });
    assert.equal(ack.ok, false);

    const adminSock = projectNs.connectSocket({ id: "s2", userId: "u_admin" });
    await adminSock.trigger("join:project", { projectId: "proj_1" }, (r) => {
      ack = r;
    });
    assert.equal(ack.ok, true);

    // Eviction on MEMBER_REMOVED
    const leftRooms = [];
    const fakeRoomSock = {
      user: { userId: "u_removed" },
      leave: (room) => leftRooms.push(room),
    };
    const eventBus = new EventEmitter();
    registerProjectListeners({
      eventBus,
      io: {
        of: () => ({
          to: () => ({ emit: () => {} }),
          in: () => ({ fetchSockets: async () => [fakeRoomSock] }),
        }),
      },
    });
    eventBus.emit(PROJECT_EVENTS.MEMBER_REMOVED, {
      projectId: "proj_1",
      organisationId: "org_1",
      userId: "u_removed",
      removedBy: "u_admin",
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.deepEqual(leftRooms, ["project:proj_1", "project:proj_1:chat"]);
  });
});
