const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const jwt = require("jsonwebtoken");

process.env.NODE_ENV = "test";
process.env.ACCESS_TOKEN_SECRET = "integration-access-secret-123456";
process.env.REFRESH_TOKEN_SECRET = "integration-refresh-secret-654321";

const db = require("../../src/infrastructure/database/models");
const mockSequelize = {
  transaction: async () => ({
    commit: async () => {},
    rollback: async () => {},
  }),
  authenticate: async () => {},
};

const { PassThrough } = require("node:stream");
const { createApp } = require("../../app");
const { generateAccessToken } = require("../../src/utils/utility");
const cloudinary = require("../../src/config/cloudinaryConfig");

let server;
let baseUrl;

const originals = {
  findMembership: db.UserOrganisation.findOne,
  findAllMemberships: db.UserOrganisation.findAll,
  updateMembership: db.UserOrganisation.update,
  destroyMembership: db.UserOrganisation.destroy,
  createMembership: db.UserOrganisation.create,
  findOrg: db.Organisation.findOne,
  findAllOrgs: db.Organisation.findAll,
  createOrg: db.Organisation.create,
  updateOrg: db.Organisation.update,
  findUser: db.User.findOne,
  findUserByPk: db.User.findByPk,
  updateUser: db.User.update,
  findProject: db.Project.findOne,
  findAllProjects: db.Project.findAll,
  createProject: db.Project.create,
  updateProject: db.Project.update,
  destroyProject: db.Project.destroy,
  findProjectMember: db.ProjectMember.findOne,
  findAllProjectMembers: db.ProjectMember.findAll,
  createProjectMember: db.ProjectMember.create,
  updateProjectMember: db.ProjectMember.update,
  countProjectMembers: db.ProjectMember.count,
  findRefreshToken: db.RefreshToken.findOne,
  findAllRefreshTokens: db.RefreshToken.findAll,
  createRefreshToken: db.RefreshToken.create,
  updateRefreshToken: db.RefreshToken.update,
  findTask: db.Task.findOne,
  findAllTasks: db.Task.findAll,
  createTask: db.Task.create,
  updateTask: db.Task.update,
  destroyTask: db.Task.destroy,
  findTaskAssignment: db.TaskAssignment.findOne,
  createTaskAssignment: db.TaskAssignment.create,
  destroyTaskAssignment: db.TaskAssignment.destroy,
  findAllTaskAssignments: db.TaskAssignment.findAll,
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
  db.UserOrganisation.findAll = originals.findAllMemberships;
  db.UserOrganisation.update = originals.updateMembership;
  db.UserOrganisation.destroy = originals.destroyMembership;
  db.UserOrganisation.create = originals.createMembership;
  db.Organisation.findOne = originals.findOrg;
  db.Organisation.findAll = originals.findAllOrgs;
  db.Organisation.create = originals.createOrg;
  db.Organisation.update = originals.updateOrg;
  db.User.findOne = originals.findUser;
  db.User.findByPk = originals.findUserByPk;
  db.User.update = originals.updateUser;
  db.Project.findOne = originals.findProject;
  db.Project.findAll = originals.findAllProjects;
  db.Project.create = originals.createProject;
  db.Project.update = originals.updateProject;
  db.Project.destroy = originals.destroyProject;
  db.ProjectMember.findOne = originals.findProjectMember;
  db.ProjectMember.findAll = originals.findAllProjectMembers;
  db.ProjectMember.create = originals.createProjectMember;
  db.ProjectMember.update = originals.updateProjectMember;
  db.ProjectMember.count = originals.countProjectMembers;
  db.RefreshToken.findOne = originals.findRefreshToken;
  db.RefreshToken.findAll = originals.findAllRefreshTokens;
  db.RefreshToken.create = originals.createRefreshToken;
  db.RefreshToken.update = originals.updateRefreshToken;
  db.Task.findOne = originals.findTask;
  db.Task.findAll = originals.findAllTasks;
  db.Task.create = originals.createTask;
  db.Task.update = originals.updateTask;
  db.Task.destroy = originals.destroyTask;
  db.TaskAssignment.findOne = originals.findTaskAssignment;
  db.TaskAssignment.create = originals.createTaskAssignment;
  db.TaskAssignment.destroy = originals.destroyTaskAssignment;
  db.TaskAssignment.findAll = originals.findAllTaskAssignments;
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

  it("denies non-member access to org-scoped project routes", async () => {
    db.UserOrganisation.findOne = async () => null;
    const token = generateAccessToken("outsider@example.com", "user_out");
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    assert.equal(
      (await fetch(`${baseUrl}/projects/org_1/proj_1`, { headers })).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1`, {
          method: "POST",
          headers,
          body: JSON.stringify({ name: "Blocked" }),
        })
      ).status,
      403,
    );
  });

  it("validates project creation payload and rejects unknown fields", async () => {
    db.UserOrganisation.findOne = async () => ({
      userId: "user_a",
      orgId: "org_1",
      role: "owner",
    });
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

  it("creates a project with owner membership and returns 404 when missing or cross-org", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.UserOrganisation.findOne = async () => ({
      userId: "user_a",
      orgId: "org_1",
      role: "owner",
    });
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

    // Cross-tenant protection: project belongs to org_2 while caller requests org_1
    db.Project.findOne = async () => ({
      projectId: "proj_other",
      organisationId: "org_2",
      name: "Other Org Project",
    });
    const crossOrgRes = await fetch(`${baseUrl}/projects/org_1/proj_other`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(crossOrgRes.status, 404);
  });

  it("enforces org management role on archive/unarchive/delete and supports update/list", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    const memberToken = generateAccessToken("m@example.com", "user_member");
    const ownerToken = generateAccessToken("o@example.com", "user_owner");

    db.UserOrganisation.findOne = async ({ where }) => ({
      userId: where.userId,
      orgId: where.orgId,
      role: where.userId === "user_owner" ? "owner" : "user",
    });

    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1/proj_1/archive`, {
          method: "PATCH",
          headers: { Authorization: `Bearer ${memberToken}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1/proj_1`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${memberToken}` },
        })
      ).status,
      403,
    );

    db.Organisation.findAll = async () => [{ orgId: "org_1" }];
    db.Project.findOne = async () => ({
      projectId: "proj_1",
      organisationId: "org_1",
      name: "Uriel API",
      isArchived: false,
    });
    db.Project.findAll = async ({ where }) =>
      where?.organisationId === "org_1"
        ? [{ projectId: "proj_1", organisationId: "org_1", isArchived: false }]
        : [];
    db.Project.update = async (data) => [
      1,
      [{ projectId: "proj_1", organisationId: "org_1", ...data }],
    ];
    db.Project.destroy = async () => 1;

    const ownerHeaders = {
      Authorization: `Bearer ${ownerToken}`,
      "Content-Type": "application/json",
    };

    const listRes = await fetch(`${baseUrl}/projects`, { headers: ownerHeaders });
    assert.equal(listRes.status, 200);
    assert.equal((await listRes.json()).length, 1);

    const updateRes = await fetch(`${baseUrl}/projects/org_1/proj_1`, {
      method: "PUT",
      headers: ownerHeaders,
      body: JSON.stringify({ name: "Uriel API v2" }),
    });
    assert.equal(updateRes.status, 200);
    assert.equal((await updateRes.json()).name, "Uriel API v2");

    const archiveRes = await fetch(`${baseUrl}/projects/org_1/proj_1/archive`, {
      method: "PATCH",
      headers: ownerHeaders,
    });
    assert.equal(archiveRes.status, 200);
    assert.equal((await archiveRes.json()).isArchived, true);

    const unarchiveRes = await fetch(
      `${baseUrl}/projects/org_1/proj_1/unarchive`,
      { method: "PATCH", headers: ownerHeaders },
    );
    assert.equal(unarchiveRes.status, 200);
    assert.equal((await unarchiveRes.json()).isArchived, false);

    const deleteRes = await fetch(`${baseUrl}/projects/org_1/proj_1`, {
      method: "DELETE",
      headers: ownerHeaders,
    });
    assert.equal(deleteRes.status, 204);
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
    db.UserOrganisation.findOne = async () => ({
      userId: "user_a",
      orgId: "org_1",
      role: "owner",
    });
    db.Project.findOne = async () => ({
      projectId: "proj_1",
      organisationId: "org_1",
    });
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

  it("supports task listing, update, status transition, assignment lifecycle, and deletion", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.UserOrganisation.findOne = async ({ where }) => ({
      userId: where.userId,
      orgId: "org_1",
      role: where.userId === "user_a" ? "owner" : "user",
    });
    db.Project.findOne = async () => ({
      projectId: "proj_1",
      organisationId: "org_1",
    });
    db.Task.findAll = async () => [
      { taskId: "task_1", projectId: "proj_1", status: "todo" },
    ];
    db.Task.findOne = async () => ({
      taskId: "task_1",
      projectId: "proj_1",
      title: "Original",
      status: "todo",
    });
    db.Task.update = async (data) => [
      1,
      [{ taskId: "task_1", projectId: "proj_1", ...data }],
    ];
    db.Task.destroy = async () => 1;
    db.User.findOne = async () => ({ userId: "user_b" });
    db.TaskAssignment.findOne = async () => null;
    db.TaskAssignment.create = async (data) => data;
    db.TaskAssignment.destroy = async () => 1;
    db.TaskAssignment.findAll = async () => [
      { taskId: "task_1", user: { userId: "user_b", email: "b@example.com" } },
    ];

    const token = generateAccessToken("a@example.com", "user_a");
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    const listRes = await fetch(`${baseUrl}/tasks/project/proj_1?status=todo`, {
      headers,
    });
    assert.equal(listRes.status, 200);
    assert.equal((await listRes.json()).data.length, 1);

    const updateRes = await fetch(`${baseUrl}/tasks/task_1`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ title: "Updated title" }),
    });
    assert.equal(updateRes.status, 200);
    assert.equal((await updateRes.json()).data.title, "Updated title");

    const statusRes = await fetch(`${baseUrl}/tasks/task_1/status`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "done" }),
    });
    assert.equal(statusRes.status, 200);
    assert.equal((await statusRes.json()).data.status, "done");

    const assignRes = await fetch(`${baseUrl}/tasks/task_1/assign`, {
      method: "POST",
      headers,
      body: JSON.stringify({ userId: "user_b" }),
    });
    assert.equal(assignRes.status, 201);

    const assigneesRes = await fetch(`${baseUrl}/tasks/task_1/assignees`, {
      headers,
    });
    assert.equal(assigneesRes.status, 200);
    assert.equal((await assigneesRes.json()).data.length, 1);

    const unassignRes = await fetch(`${baseUrl}/tasks/task_1/assign`, {
      method: "DELETE",
      headers,
      body: JSON.stringify({ userId: "user_b" }),
    });
    assert.equal(unassignRes.status, 200);

    const deleteRes = await fetch(`${baseUrl}/tasks/task_1`, {
      method: "DELETE",
      headers,
    });
    assert.equal(deleteRes.status, 204);
  });
});

describe("Phase 4: Additional Auth, Users & Organisations integration checks", () => {
  it("validates GET /auth/confirm-email query token and POST /auth/login / reset-password payloads", async () => {
    const missingTokenRes = await fetch(`${baseUrl}/auth/confirm-email`);
    assert.equal(missingTokenRes.status, 400);

    const badLoginRes = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "not-an-email" }),
    });
    assert.equal(badLoginRes.status, 400);

    db.User.findOne = async () => null;
    const resetRes = await fetch(`${baseUrl}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nobody@example.com" }),
    });
    assert.equal(resetRes.status, 200);
  });

  it("allows authenticated user to read and update own profile and rejects protected fields", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.User.findOne = async () => ({
      userId: "user_a",
      firstName: "Ada",
      lastName: "Lovelace",
      email: "a@example.com",
    });
    db.Organisation.findAll = async () => [
      { orgId: "org_1", orgName: "Analytical Engine" },
    ];
    db.User.update = async () => [1];

    const token = generateAccessToken("a@example.com", "user_a");
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    const getRes = await fetch(`${baseUrl}/users/user_a`, { headers });
    const getBody = await getRes.json();
    assert.equal(getRes.status, 200);
    assert.equal(getBody.user.userId, "user_a");

    const patchRes = await fetch(`${baseUrl}/users/update/user_a`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ firstName: "Augusta" }),
    });
    assert.equal(patchRes.status, 200);

    const badPatchRes = await fetch(`${baseUrl}/users/update/user_a`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ isVerified: true }),
    });
    assert.ok(badPatchRes.status === 400 || badPatchRes.status === 422);
  });

  it("creates an organisation and rejects invalid payloads", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.User.findOne = async () => ({
      userId: "user_a",
      firstName: "Ada",
      lastName: "Lovelace",
    });
    db.Organisation.create = async (data) => ({ orgId: "org_new", ...data });
    db.UserOrganisation.create = async (data) => data;

    const token = generateAccessToken("a@example.com", "user_a");
    const headers = {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };

    const badRes = await fetch(`${baseUrl}/organisations`, {
      method: "POST",
      headers,
      body: JSON.stringify({ orgName: "" }),
    });
    assert.equal(badRes.status, 400);

    const okRes = await fetch(`${baseUrl}/organisations`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        orgName: "Uriel Labs",
        description: "Core engineering org",
      }),
    });
    const okBody = await okRes.json();
    assert.equal(okRes.status, 201);
    assert.equal(okBody.data.orgId, "org_new");
  });
});

describe("Phase 5A & 5B: Cross-tenant task BOLA, org transfer, sessions & project RBAC", () => {
  it("5A.1 blocks non-org-member from all task endpoints and rejects cross-org assignees", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.Project.findOne = async () => ({
      projectId: "proj_1",
      organisationId: "org_a",
    });
    db.Task.findOne = async () => ({
      taskId: "task_1",
      projectId: "proj_1",
      title: "Secret Task",
      status: "todo",
    });
    db.User.findOne = async ({ where }) => ({ userId: where.userId });
    db.UserOrganisation.findOne = async ({ where }) => {
      if (where.orgId === "org_a" && where.userId === "owner_a") {
        return { userId: "owner_a", orgId: "org_a", role: "owner" };
      }
      return null;
    };

    const outsiderToken = generateAccessToken("out@b.com", "user_b");
    const outsiderHeaders = {
      Authorization: `Bearer ${outsiderToken}`,
      "Content-Type": "application/json",
    };

    assert.equal((await fetch(`${baseUrl}/tasks/task_1`, { headers: outsiderHeaders })).status, 403);
    assert.equal((await fetch(`${baseUrl}/tasks/project/proj_1`, { headers: outsiderHeaders })).status, 403);
    assert.equal(
      (
        await fetch(`${baseUrl}/tasks/project/proj_1`, {
          method: "POST",
          headers: outsiderHeaders,
          body: JSON.stringify({ title: "Injected" }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/tasks/task_1`, {
          method: "PATCH",
          headers: outsiderHeaders,
          body: JSON.stringify({ title: "Hacked" }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/tasks/task_1/status`, {
          method: "PATCH",
          headers: outsiderHeaders,
          body: JSON.stringify({ status: "done" }),
        })
      ).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/tasks/task_1/assignees`, { headers: outsiderHeaders })).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/tasks/task_1/assign`, {
          method: "POST",
          headers: outsiderHeaders,
          body: JSON.stringify({ userId: "user_b" }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/tasks/task_1`, {
          method: "DELETE",
          headers: outsiderHeaders,
        })
      ).status,
      403,
    );

    const ownerToken = generateAccessToken("owner@a.com", "owner_a");
    const crossAssignRes = await fetch(`${baseUrl}/tasks/task_1/assign`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: "user_b" }),
    });
    assert.equal(crossAssignRes.status, 400);
  });

  it("5A.2 enforces owner-only POST /organisations/:orgId/transfer-ownership", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.Organisation.findOne = async () => ({
      orgId: "org_1",
      ownerId: "user_owner",
    });
    db.Organisation.update = async () => [1];
    db.UserOrganisation.update = async () => [1];
    db.UserOrganisation.findOne = async ({ where }) => ({
      userId: where.userId,
      orgId: where.orgId,
      role: where.userId === "user_owner" ? "owner" : "admin",
    });

    const adminToken = generateAccessToken("admin@example.com", "user_admin");
    const deniedRes = await fetch(
      `${baseUrl}/organisations/org_1/transfer-ownership`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ newOwnerId: "user_admin" }),
      },
    );
    assert.equal(deniedRes.status, 403);

    const ownerToken = generateAccessToken("owner@example.com", "user_owner");
    const okRes = await fetch(
      `${baseUrl}/organisations/org_1/transfer-ownership`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ownerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ newOwnerId: "user_admin" }),
      },
    );
    const okBody = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okBody.data.ownerId, "user_admin");
    assert.equal(okBody.data.previousOwnerId, "user_owner");
  });

  it("5B.1 supports listing, revoking, and logging out all refresh sessions", async () => {
    db.RefreshToken.findAll = async () => [
      {
        tokenId: "rt_1",
        familyId: "fam_1",
        deviceInfo: "Chrome Linux",
        ipAddress: "127.0.0.1",
        lastUsedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
        createdAt: new Date(),
      },
    ];
    db.RefreshToken.findOne = async ({ where }) =>
      where.tokenId === "rt_1" && where.userId === "user_a"
        ? { tokenId: "rt_1", userId: "user_a", familyId: "fam_1", revokedAt: null }
        : null;
    db.RefreshToken.update = async () => [1];
    db.User.findByPk = async () => ({
      userId: "user_a",
      refreshToken: null,
      async save() {},
    });

    assert.equal((await fetch(`${baseUrl}/auth/sessions`)).status, 401);

    const token = generateAccessToken("a@example.com", "user_a");
    const headers = { Authorization: `Bearer ${token}` };

    const listRes = await fetch(`${baseUrl}/auth/sessions`, { headers });
    const listBody = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.length, 1);
    assert.equal(listBody.data[0].tokenId, "rt_1");
    assert.equal("token" in listBody.data[0], false);

    const revokeRes = await fetch(`${baseUrl}/auth/sessions/rt_1`, {
      method: "DELETE",
      headers,
    });
    assert.equal(revokeRes.status, 200);

    const missingRes = await fetch(`${baseUrl}/auth/sessions/missing`, {
      method: "DELETE",
      headers,
    });
    assert.equal(missingRes.status, 404);

    const logoutAllRes = await fetch(`${baseUrl}/auth/logout-all`, {
      method: "POST",
      headers,
    });
    assert.equal(logoutAllRes.status, 200);
  });

  it("5B.2 & 5B.3 enforces hybrid RBAC on project read/members endpoints", async () => {
    db.sequelize.transaction = mockSequelize.transaction;
    db.Project.findOne = async () => ({
      projectId: "proj_1",
      organisationId: "org_1",
      name: "Core",
    });
    db.User.findOne = async ({ where }) => ({ userId: where.userId });
    db.UserOrganisation.findOne = async ({ where }) => ({
      userId: where.userId,
      orgId: "org_1",
      role: where.userId === "u_owner" ? "owner" : "user",
    });
    db.ProjectMember.findOne = async ({ where }) => {
      if (where.userId === "u_proj_member") {
        return {
          id: "pm_1",
          projectId: "proj_1",
          userId: "u_proj_member",
          role: "member",
          isActive: true,
        };
      }
      return null;
    };
    db.ProjectMember.findAll = async () => [
      { id: "pm_1", projectId: "proj_1", userId: "u_proj_member", role: "member", isActive: true },
    ];
    db.ProjectMember.create = async (data) => ({ id: "pm_new", ...data });

    const nonMemberToken = generateAccessToken("nm@example.com", "u_org_only");
    const memberToken = generateAccessToken("pm@example.com", "u_proj_member");
    const ownerToken = generateAccessToken("o@example.com", "u_owner");

    // Org `user` NOT in ProjectMembers cannot view project or its members
    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1/proj_1`, {
          headers: { Authorization: `Bearer ${nonMemberToken}` },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1/proj_1/members`, {
          headers: { Authorization: `Bearer ${nonMemberToken}` },
        })
      ).status,
      403,
    );

    // Active project `member` can list members, cannot add members
    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1/proj_1/members`, {
          headers: { Authorization: `Bearer ${memberToken}` },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/projects/org_1/proj_1/members`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${memberToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ userId: "u_org_only", role: "member" }),
        })
      ).status,
      403,
    );

    // Org `owner` can add project members
    const addRes = await fetch(`${baseUrl}/projects/org_1/proj_1/members`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ userId: "u_org_only", role: "lead" }),
    });
    assert.equal(addRes.status, 201);
    assert.equal((await addRes.json()).data.role, "lead");
  });
});
