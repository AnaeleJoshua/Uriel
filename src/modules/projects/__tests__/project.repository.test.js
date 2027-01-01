const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const ProjectRepository = require("../project.repository");
const ProjectMemberRepository = require("../projectMember.repository");

describe("ProjectRepository & ProjectMemberRepository (src/modules/projects)", () => {
  it("ProjectRepository findById, update, archive, unArchive, delete, restoreProject", async () => {
    const calls = [];
    const repo = new ProjectRepository({
      Project: {
        findOne: async (query) => {
          calls.push(["findOne", query]);
          return { projectId: "p_1" };
        },
        update: async (values, opts) => {
          calls.push(["update", values, opts]);
          return [1, [{ projectId: "p_1", ...values }]];
        },
        destroy: async (opts) => {
          calls.push(["destroy", opts]);
          return 1;
        },
        restore: async (opts) => {
          calls.push(["restore", opts]);
          return 1;
        },
      },
    });

    assert.equal((await repo.findById("p_1")).projectId, "p_1");
    assert.equal((await repo.update("p_1", { name: "New" })).name, "New");
    assert.equal((await repo.archive("p_1")).isArchived, true);
    assert.equal((await repo.unArchive("p_1")).isArchived, false);
    assert.equal(await repo.delete("p_1"), 1);
    assert.equal(await repo.restoreProject("p_1"), 1);

    assert.deepEqual(calls[0][1].where, { projectId: "p_1" });
    assert.equal(calls[1][2].returning, true);
    assert.deepEqual(calls[2][1], { isArchived: true });
    assert.deepEqual(calls[3][1], { isArchived: false });
    assert.deepEqual(calls[4][1].where, { projectId: "p_1" });
    assert.deepEqual(calls[5][1].where, { projectId: "p_1" });
  });

  it("ProjectRepository.update returns null when no rows updated", async () => {
    const repo = new ProjectRepository({
      Project: {
        update: async () => [0, []],
      },
    });

    assert.equal(await repo.update("missing", { name: "X" }), null);
  });

  it("ProjectRepository.findActiveByOrganisation filters by organisationId and isArchived: false", async () => {
    let capturedQuery = null;
    const repo = new ProjectRepository({
      Project: {
        findAll: async (query) => {
          capturedQuery = query;
          return [{ projectId: "p_1", organisationId: "org_1", isArchived: false }];
        },
      },
    });

    const rows = await repo.findActiveByOrganisation("org_1");
    assert.equal(rows.length, 1);
    assert.deepEqual(capturedQuery.where, {
      organisationId: "org_1",
      isArchived: false,
    });
  });

  it("ProjectMemberRepository findById, update, and softDelete", async () => {
    const calls = [];
    const repo = new ProjectMemberRepository({
      ProjectMember: {
        findOne: async (query) => {
          calls.push(["findOne", query]);
          return { id: "pm_1" };
        },
        update: async (values, opts) => {
          calls.push(["update", values, opts]);
          return [1, [{ id: "pm_1", ...values }]];
        },
      },
    });

    assert.equal((await repo.findById("pm_1")).id, "pm_1");
    assert.equal((await repo.update("pm_1", { role: "admin" })).role, "admin");
    await repo.softDelete("pm_1", "owner_1");

    assert.deepEqual(calls[0][1].where, { id: "pm_1" });
    assert.equal(calls[1][2].returning, true);
    assert.equal(calls[2][1].isActive, false);
    assert.equal(calls[2][1].removedBy, "owner_1");
    assert.ok(calls[2][1].removedAt instanceof Date);
    assert.deepEqual(calls[2][2].where, { id: "pm_1" });
  });
});
