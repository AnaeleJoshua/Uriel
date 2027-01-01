const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "socket-test-access-secret-123456";

const { createSocketAuth } = require("../../src/socket/authMiddleware");
const { createPresenceTracker } = require("../../src/socket/presence");
const {
  getDirectMessageRoom,
} = require("../../src/socket/namespaces/directMessage.ns");
const createSocketServer = require("../../src/socket");
const {
  QueueManager,
  QUEUES,
  parseRedisConnection,
} = require("../../src/infrastructure/queue/QueueManager");
const {
  registerAuthListeners,
} = require("../../src/modules/auth/auth.listeners");
const AUTH_EVENTS = require("../../src/modules/auth/auth.events");
const {
  registerTaskListeners,
} = require("../../src/modules/tasks/task.listeners");
const TASK_EVENTS = require("../../src/modules/tasks/task.events");
const {
  registerProjectListeners,
} = require("../../src/modules/projects/project.listeners");
const PROJECT_EVENTS = require("../../src/modules/projects/project.events");

const noopLogger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

function createFakeIo() {
  const emitted = [];
  const makeEmitter = (namespace, room) => ({
    emit: (event, payload) => emitted.push({ namespace, room, event, payload }),
  });
  return {
    emitted,
    to: (room) => makeEmitter("/", room),
    of: (ns) => ({
      to: (room) => makeEmitter(ns, room),
    }),
  };
}

describe("Phase 3, Step 3: Socket.IO auth, presence, namespaces & event bridges", () => {
  it("socketAuth verifies valid access tokens and rejects missing/blacklisted/refresh tokens", async () => {
    const secret = process.env.ACCESS_TOKEN_SECRET;
    const accessToken = jwt.sign(
      { userId: "u1", email: "ada@example.com", type: "access" },
      secret,
    );
    const blacklistedToken = jwt.sign(
      { userId: "u2", email: "revoked@example.com", type: "access" },
      secret,
    );
    const refreshToken = jwt.sign(
      { userId: "u1", email: "ada@example.com", type: "refresh" },
      secret,
    );

    const auth = createSocketAuth({
      getSecret: () => secret,
      redisClient: {
        isOpen: true,
        get: async (key) => (key === `bl_${blacklistedToken}` ? "1" : null),
      },
      isProduction: () => true,
      logger: noopLogger,
    });

    const okSocket = { id: "s1", handshake: { auth: { token: accessToken } } };
    await new Promise((resolve, reject) =>
      auth(okSocket, (err) => (err ? reject(err) : resolve())),
    );
    assert.deepEqual(okSocket.user, {
      userId: "u1",
      email: "ada@example.com",
    });

    const missingErr = await new Promise((resolve) =>
      auth({ id: "s2", handshake: {} }, resolve),
    );
    assert.match(missingErr.message, /Authentication required/);

    const revokedErr = await new Promise((resolve) =>
      auth(
        { id: "s3", handshake: { auth: { token: blacklistedToken } } },
        resolve,
      ),
    );
    assert.match(revokedErr.message, /revoked/);

    const refreshErr = await new Promise((resolve) =>
      auth(
        { id: "s4", handshake: { headers: { authorization: `Bearer ${refreshToken}` } } },
        resolve,
      ),
    );
    assert.match(refreshErr.message, /Invalid or expired/);
  });

  it("presence tracker tracks online users with TTL and handles closed Redis", async () => {
    const hash = new Map();
    let clock = 1000;
    const fakeRedis = {
      isOpen: true,
      hSet: async (_, k, v) => hash.set(k, v),
      hDel: async (_, k) => hash.delete(k),
      hGet: async (_, k) => hash.get(k) ?? null,
      hmGet: async (_, keys) => keys.map((k) => hash.get(k) ?? null),
    };
    const presence = createPresenceTracker({
      getClient: () => fakeRedis,
      logger: noopLogger,
      ttlMs: 5000,
      now: () => clock,
    });

    await presence.setOnline("u1");
    await presence.setOnline("u2");
    assert.equal(await presence.isOnline("u1"), true);
    assert.deepEqual(await presence.getOnlineUsers(["u1", "u2", "u3"]), [
      "u1",
      "u2",
    ]);

    clock += 6000;
    assert.equal(await presence.isOnline("u1"), false);
    await presence.heartbeat("u2");
    assert.deepEqual(await presence.getOnlineUsers(["u1", "u2"]), ["u2"]);

    await presence.setOffline("u2");
    assert.equal(await presence.isOnline("u2"), false);
  });

  it("computes deterministic direct message room names regardless of user order", () => {
    assert.equal(
      getDirectMessageRoom("user_b", "user_a"),
      "dm:user_a:user_b",
    );
    assert.equal(
      getDirectMessageRoom("user_a", "user_b"),
      "dm:user_a:user_b",
    );
  });

  it("initializes Socket.IO server with /org, /project, and /dm namespaces", async () => {
    const server = http.createServer();
    const io = await createSocketServer(server, {
      useRedisAdapter: false,
      logger: noopLogger,
      socketAuth: (socket, next) => next(),
    });
    try {
      assert.ok(io._nsps.has("/org"));
      assert.ok(io._nsps.has("/project"));
      assert.ok(io._nsps.has("/dm"));
      assert.equal(typeof io.closeAll, "function");
    } finally {
      await io.closeAll();
    }
  });

  it("bridges project and task domain events to Socket.IO rooms", async () => {
    const eventBus = new EventEmitter();
    const io = createFakeIo();

    registerProjectListeners({ eventBus, io, logger: noopLogger });
    registerTaskListeners({ eventBus, io, logger: noopLogger });

    eventBus.emit(PROJECT_EVENTS.ARCHIVED, {
      projectId: "p1",
      organisationId: "o1",
    });
    eventBus.emit(TASK_EVENTS.ASSIGNED, {
      taskId: "t1",
      projectId: "p1",
      userId: "u9",
    });
    await new Promise((r) => setImmediate(r));

    assert.ok(
      io.emitted.some(
        (e) =>
          e.namespace === "/org" &&
          e.room === "org:o1" &&
          e.event === PROJECT_EVENTS.ARCHIVED,
      ),
    );
    assert.ok(
      io.emitted.some(
        (e) =>
          e.namespace === "/project" &&
          e.room === "project:p1" &&
          e.event === TASK_EVENTS.ASSIGNED,
      ),
    );
    assert.ok(
      io.emitted.some(
        (e) =>
          e.namespace === "/" &&
          e.room === "user:u9" &&
          e.event === TASK_EVENTS.ASSIGNED,
      ),
    );
  });
});

describe("Phase 3, Step 4: BullMQ QueueManager & domain listener integration", () => {
  it("parses redis:// and rediss:// URLs with maxRetriesPerRequest: null", () => {
    const conn = parseRedisConnection("rediss://user:pass@cache.example.com:6380/2");
    assert.equal(conn.host, "cache.example.com");
    assert.equal(conn.port, 6380);
    assert.equal(conn.username, "user");
    assert.equal(conn.password, "pass");
    assert.equal(conn.db, 2);
    assert.equal(conn.maxRetriesPerRequest, null);
    assert.deepEqual(conn.tls, {});
  });

  it("enqueues jobs and runs email + audit workers via injected Queue/Worker classes", async () => {
    const jobs = [];
    const processors = new Map();
    const sentEmails = [];
    const auditLogs = [];

    class FakeQueue {
      constructor(name) {
        this.name = name;
      }
      async add(jobName, data) {
        const job = { id: `job_${jobs.length + 1}`, name: jobName, data };
        jobs.push({ queue: this.name, job });
        return job;
      }
      async close() {}
    }

    class FakeWorker {
      constructor(name, processor) {
        processors.set(name, processor);
      }
      on() {}
      async close() {}
    }

    const qm = new QueueManager({
      connection: { host: "127.0.0.1", port: 6379, maxRetriesPerRequest: null },
      QueueClass: FakeQueue,
      WorkerClass: FakeWorker,
      logger: noopLogger,
    });

    qm.startDefaultWorkers({
      emailProvider: {
        isConfigured: () => true,
        sendTemplateEmail: async (msg) => sentEmails.push(msg),
      },
      auditLogModel: {
        create: async (record) => auditLogs.push(record),
      },
    });

    const eventBus = new EventEmitter();
    registerAuthListeners({
      eventBus,
      emailProvider: {
        isConfigured: () => true,
        sendTemplateEmail: async () => {
          throw new Error("Should have used QueueManager instead of direct send");
        },
      },
      queueManager: qm,
      logger: noopLogger,
    });

    eventBus.emit(AUTH_EVENTS.USER_REGISTERED, {
      user: {
        userId: "u1",
        email: "ada@example.com",
        firstName: "Ada",
        update: async () => {},
      },
      hostUrl: "http://localhost:4000",
    });
    await new Promise((r) => setImmediate(r));

    const emailJob = jobs.find((j) => j.queue === QUEUES.EMAIL);
    const auditJob = jobs.find((j) => j.queue === QUEUES.AUDIT);
    assert.ok(emailJob, "Expected email job to be enqueued");
    assert.ok(auditJob, "Expected audit job to be enqueued");

    await processors.get(QUEUES.EMAIL)(emailJob.job);
    await processors.get(QUEUES.AUDIT)(auditJob.job);

    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, "ada@example.com");
    assert.equal(auditLogs.length, 1);
    assert.equal(auditLogs[0].action, AUTH_EVENTS.USER_REGISTERED);
    assert.equal(auditLogs[0].resourceType, "user");

    await qm.close();
  });

  it("falls back to direct email send when QueueManager is disabled", async () => {
    const sentEmails = [];
    const qm = new QueueManager({
      connection: null,
      redisUrl: null,
      enabled: false,
      logger: noopLogger,
    });
    assert.equal(qm.isEnabled(), false);

    const eventBus = new EventEmitter();
    registerAuthListeners({
      eventBus,
      emailProvider: {
        isConfigured: () => true,
        sendTemplateEmail: async (msg) => sentEmails.push(msg),
      },
      queueManager: qm,
      logger: noopLogger,
    });

    eventBus.emit(AUTH_EVENTS.PASSWORD_RESET_REQUESTED, {
      user: { userId: "u1", email: "ada@example.com", firstName: "Ada" },
      rawToken: "raw-reset-token",
      hostUrl: "http://localhost:4000",
    });
    await new Promise((r) => setImmediate(r));

    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, "ada@example.com");
  });
});
