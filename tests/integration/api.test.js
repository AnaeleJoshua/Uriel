const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.ACCESS_TOKEN_SECRET = "integration-access-secret-123456";
process.env.REFRESH_TOKEN_SECRET = "integration-refresh-secret-654321";

// Stub modelInit before requiring app so integration tests need no live Postgres
const db = require("../../models");
const mockSequelize = {
  transaction: async () => ({
    commit: async () => {},
    rollback: async () => {},
  }),
  authenticate: async () => {},
};
const modelInitPath = require.resolve("../../src/models/modelInit");
require.cache[modelInitPath] = {
  id: modelInitPath,
  filename: modelInitPath,
  loaded: true,
  exports: Promise.resolve({ sequelize: mockSequelize, models: db }),
};

const { PassThrough } = require("node:stream");
const { createApp } = require("../../app");
const { generateAccessToken } = require("../../src/utils/utility");
const cloudinary = require("../../src/config/cloudinaryConfig");

let server;
let baseUrl;

const originals = {
  findMembership: db.UserOrganisation.findOne,
  destroyMembership: db.UserOrganisation.destroy,
  findOrg: db.Organisation.findOne,
  findUser: db.User.findOne,
  findUserByPk: db.User.findByPk,
  findProject: db.Project.findOne,
  createProject: db.Project.create,
  createProjectMember: db.ProjectMember.create,
  findTask: db.Task.findOne,
  createTask: db.Task.create,
  sequelizeTransaction: db.sequelize.transaction,
  uploadStream: cloudinary.uploader.upload_stream,
};

before(async () => {
  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}/api/v1`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

afterEach(() => {
  db.UserOrganisation.findOne = originals.findMembership;
  db.UserOrganisation.destroy = originals.destroyMembership;
  db.Organisation.findOne = originals.findOrg;
  db.User.findOne = originals.findUser;
  db.User.findByPk = originals.findUserByPk;
  db.Project.findOne = originals.findProject;
  db.Project.create = originals.createProject;
  db.ProjectMember.create = originals.createProjectMember;
  db.Task.findOne = originals.findTask;
  db.Task.create = originals.createTask;
  db.sequelize.transaction = originals.sequelizeTransaction;
  cloudinary.uploader.upload_stream = originals.uploadStream;
});

describe("Health & routing smoke tests", () => {
  it("GET /api/v1/health returns 200 ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.status, "ok");
  });

  it("unknown /api route returns 404 JSON error", async () => {
    const res = await fetch(`${baseUrl}/does-not-exist`);
    const body = await res.json();
    assert.equal(res.status, 404);
    assert.equal(body.status, "error");
  });
});

describe("SEC-06: Authentication middleware responses", () => {
  it("rejects missing, malformed, and expired tokens with generic 401", async () => {
    const expired = jwt.sign(
      { email: "a@b.com", userId: "u1", type: "access" },
      process.env.ACCESS_TOKEN_SECRET,
      { expiresIn: -10 },
    );

    for (const headers of [
      {},
      { Authorization: "Basic abc" },
      { Authorization: "Bearer not-a-jwt" },
      { Authorization: `Bearer ${expired}` },
    ]) {
      const res = await fetch(`${baseUrl}/users/u1`, { headers });
      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.status, "error");
      assert.equal(body.err, undefined);
    }
  });
});

describe("API-02 & API-04: Validation status codes", () => {
  it("POST /api/v1/auth/register returns 400 for invalid payload", async () => {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "bad-email",
        password: "short",
      }),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.status, "error");
    assert.ok(Array.isArray(body.errors));
  });
});

describe("SEC-02: User profile ownership enforcement", () => {
  it("blocks user A from reading, updating, or uploading user B's profile/avatar", async () => {
    const tokenA = generateAccessToken("a@example.com", "user_a");
    const authHeader = {
      Authorization: `Bearer ${tokenA}`,
      "Content-Type": "application/json",
    };

    const getRes = await fetch(`${baseUrl}/users/user_b`, { headers: authHeader });
    assert.equal(getRes.status, 403);

    const patchRes = await fetch(`${baseUrl}/users/update/user_b`, {
      method: "PATCH",
      headers: authHeader,
      body: JSON.stringify({ firstName: "Mallory" }),
    });
    assert.equal(patchRes.status, 403);

    const avatarGetRes = await fetch(`${baseUrl}/users/user_b/avatar`, {
      headers: authHeader,
    });
    assert.equal(avatarGetRes.status, 403);

    const uploadRes = await fetch(`${baseUrl}/users/user_b/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(uploadRes.status, 403);
  });
});

describe("SEC-03, SEC-04 & SEC-05: Organisation authorisation", () => {
  it("denies non-member access to GET /organisations/:orgId", async () => {
    db.UserOrganisation.findOne = async () => null;
    const token = generateAccessToken("outsider@example.com", "user_out");

    const res = await fetch(`${baseUrl}/organisations/org_1`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 403);
  });

  it("denies regular user role from admin/owner organisation routes", async () => {
    db.UserOrganisation.findOne = async () => ({
      userId: "user_member",
      orgId: "org_1",
      role: "user",
    });
    const token = generateAccessToken("member@example.com", "user_member");
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    assert.equal((await fetch(`${baseUrl}/organisations/org_1/allUsers`, { headers })).status, 403);
    assert.equal(
      (await fetch(`${baseUrl}/organisations/org_1/addUser`, { method: "POST", headers, body: JSON.stringify({ userId: "u2" }) })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/organisations/org_1/assign-Admin`, { method: "PATCH", headers, body: JSON.stringify({ userId: "u2" }) })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/organisations/org_1/remove-user`, { method: "DELETE", headers, body: JSON.stringify({ userId: "u2" }) })).status,
      403,
    );
  });

  it("denies admin from owner-only assign-Admin endpoint", async () => {
    db.UserOrganisation.findOne = async () => ({
      userId: "user_admin",
      orgId: "org_1",
      role: "admin",
    });
    const token = generateAccessToken("admin@example.com", "user_admin");

    const res = await fetch(`${baseUrl}/organisations/org_1/assign-Admin`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: "u2" }),
    });
    assert.equal(res.status, 403);
  });

  it("POST /organisations/:orgId/leave ignores body.userId and removes only caller", async () => {
    let destroyedWhere = null;
    db.sequelize.transaction = mockSequelize.transaction;
    db.UserOrganisation.findOne = async ({ where }) => ({
      userId: where.userId,
      orgId: where.orgId,
      role: "user",
    });
    db.Organisation.findOne = async () => ({
      orgId: "org_1",
      ownerId: "user_owner",
    });
    db.UserOrganisation.destroy = async ({ where }) => {
      destroyedWhere = where;
      return 1;
    };

    const token = generateAccessToken("caller@example.com", "user_caller");
    const res = await fetch(`${baseUrl}/organisations/org_1/leave`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: "victim_user" }),
    });

    assert.equal(res.status, 200);
    assert.deepEqual(destroyedWhere, { userId: "user_caller", orgId: "org_1" });
  });

  it("prevents organisation owner from leaving without transferring ownership", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.UserOrganisation.findOne = async () => ({
      userId: "user_owner",
      orgId: "org_1",
      role: "owner",
    });
    db.Organisation.findOne = async () => ({
      orgId: "org_1",
      ownerId: "user_owner",
    });

    const token = generateAccessToken("owner@example.com", "user_owner");
    const res = await fetch(`${baseUrl}/organisations/org_1/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });

    assert.equal(res.status, 400);
  });
});

describe("Avatar upload image signature validation", () => {
  it("rejects spoofed non-image file with allowed image MIME type before Cloudinary upload", async () => {
    let cloudinaryCalled = false;
    cloudinary.uploader.upload_stream = () => {
      cloudinaryCalled = true;
      return new PassThrough();
    };

    const tokenA = generateAccessToken("a@example.com", "user_a");
    const form = new FormData();
    form.append(
      "avatar",
      new Blob(["<script>alert(1)</script>"], { type: "image/png" }),
      "evil.png",
    );

    const res = await fetch(`${baseUrl}/users/user_a/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: form,
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.status, "error");
    assert.equal(cloudinaryCalled, false);
  });

  it("rejects image whose magic bytes do not match its declared MIME type", async () => {
    let cloudinaryCalled = false;
    cloudinary.uploader.upload_stream = () => {
      cloudinaryCalled = true;
      return new PassThrough();
    };

    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const tokenA = generateAccessToken("a@example.com", "user_a");
    const form = new FormData();
    form.append(
      "avatar",
      new Blob([pngBytes], { type: "image/jpeg" }),
      "mismatched.jpg",
    );

    const res = await fetch(`${baseUrl}/users/user_a/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: form,
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.status, "error");
    assert.equal(cloudinaryCalled, false);
  });

  it("uploads valid image when magic bytes match declared MIME type", async () => {
    let cloudinaryCalled = false;
    cloudinary.uploader.upload_stream = (options, cb) => {
      cloudinaryCalled = true;
      const stream = new PassThrough();
      stream.on("finish", () => {
        cb(null, {
          secure_url: "https://res.cloudinary.com/demo/image/upload/avatar.png",
          public_id: `${options.folder}/${options.public_id}`,
        });
      });
      return stream;
    };

    db.sequelize.transaction = mockSequelize.transaction;
    db.User.findByPk = async () => ({
      userId: "user_a",
      displayImage: null,
      save: async () => {},
    });

    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const tokenA = generateAccessToken("a@example.com", "user_a");
    const form = new FormData();
    form.append(
      "avatar",
      new Blob([pngBytes], { type: "image/png" }),
      "avatar.png",
    );

    const res = await fetch(`${baseUrl}/users/user_a/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenA}` },
      body: form,
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.status, "success");
    assert.equal(
      body.avatarUrl,
      "https://res.cloudinary.com/demo/image/upload/avatar.png",
    );
    assert.equal(cloudinaryCalled, true);
  });
});

describe("Phase 2.4: Projects routes mounted via createApp()", () => {
  it("requires authentication on /api/v1/projects", async () => {
    const res = await fetch(`${baseUrl}/projects`);
    assert.equal(res.status, 401);
  });

  it("validates project creation payload and rejects unknown fields", async () => {
    const token = generateAccessToken("a@example.com", "user_a");
    const res = await fetch(`${baseUrl}/projects/org_1`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "", ownerId: "spoofed" }),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.status, "error");
    assert.ok(Array.isArray(body.errors));
  });

  it("creates a project with owner membership and returns 404 when missing", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    let createdMember = null;
    db.Project.create = async (data) => ({ projectId: "proj_1", ...data });
    db.ProjectMember.create = async (data) => {
      createdMember = data;
      return data;
    };
    db.Project.findOne = async () => null;

    const token = generateAccessToken("a@example.com", "user_a");
    const createRes = await fetch(`${baseUrl}/projects/org_1`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name: "Uriel API", description: "Core backend" }),
    });
    const created = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.equal(created.projectId, "proj_1");
    assert.equal(created.organisationId, "org_1");
    assert.deepEqual(createdMember, {
      projectId: "proj_1",
      userId: "user_a",
      role: "owner",
    });

    const missingRes = await fetch(`${baseUrl}/projects/org_1/missing_proj`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(missingRes.status, 404);
  });
});

describe("Phase 2.5: Tasks routes mounted via createApp()", () => {
  it("requires authentication on /api/v1/tasks", async () => {
    const res = await fetch(`${baseUrl}/tasks/task_1`);
    assert.equal(res.status, 401);
  });

  it("validates task creation payload and rejects unknown fields", async () => {
    const token = generateAccessToken("a@example.com", "user_a");
    const res = await fetch(`${baseUrl}/tasks/project/proj_1`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ title: "", createdBy: "spoofed" }),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.status, "error");
    assert.ok(Array.isArray(body.errors));
  });

  it("creates a task in an existing project and returns 404 for a missing task", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.Project.findOne = async () => ({ projectId: "proj_1" });
    db.Task.create = async (data) => ({ taskId: "task_1", ...data });
    db.Task.findOne = async () => null;

    const token = generateAccessToken("a@example.com", "user_a");
    const createRes = await fetch(`${baseUrl}/tasks/project/proj_1`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Ship tasks module",
        status: "in_progress",
      }),
    });
    const created = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.equal(created.status, "success");
    assert.equal(created.data.taskId, "task_1");
    assert.equal(created.data.projectId, "proj_1");
    assert.equal(created.data.createdBy, "user_a");

    const missingRes = await fetch(`${baseUrl}/tasks/missing_task`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(missingRes.status, 404);
  });
});
