const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const ProjectService = require("../project.service");
const PROJECT_EVENTS = require("../project.events");
const { ORG_ROLES } = require("../../../shared/constants/roles");
const { NotFoundError } = require("../../../shared/errors");

function createMockSequelize() {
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
  return {
    tx,
    async transaction() {
      return tx;
    },
  };
}

describe("ProjectService (src/modules/projects)", () => {
  it("createProject creates project + owner membership in transaction and emits event post-commit", async () => {
    const sequelize = createMockSequelize();
    const addedMembers = [];
    const emitted = [];

    const service = new ProjectService({
      projectRepository: {
        create: async (data) => ({ projectId: "proj_1", ...data }),
      },
      projectMemberRepository: {
        create: async (data) => addedMembers.push(data),
      },
      sequelize,
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const project = await service.createProject({
      name: "Core Platform",
      organisationId: "org_1",
      ownerId: "user_1",
      createdBy: "user_1",
      updatedBy: "user_1",
    });

    assert.equal(sequelize.tx.committed, true);
    assert.equal(project.projectId, "proj_1");
    assert.deepEqual(addedMembers, [
      { projectId: "proj_1", userId: "user_1", role: ORG_ROLES.OWNER },
    ]);
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, PROJECT_EVENTS.CREATED);
  });

  it("updateProject updates project and emits event; throws NotFoundError when missing", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];

    const service = new ProjectService({
      projectRepository: {
        update: async (id, data) =>
          id === "proj_1"
            ? { projectId: id, organisationId: "org_1", ...data }
            : null,
      },
      projectMemberRepository: {},
      sequelize,
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const updated = await service.updateProject("proj_1", { name: "Renamed" });
    assert.equal(sequelize.tx.committed, true);
    assert.equal(updated.name, "Renamed");
    assert.equal(emitted[0].event, PROJECT_EVENTS.UPDATED);

    const sequelizeMissing = createMockSequelize();
    const missingService = new ProjectService({
      projectRepository: { update: async () => null },
      projectMemberRepository: {},
      sequelize: sequelizeMissing,
    });
    await assert.rejects(
      () => missingService.updateProject("missing", { name: "X" }),
      NotFoundError,
    );
    assert.equal(sequelizeMissing.tx.rolledBack, true);
  });

  it("archiveProject and unArchiveProject emit lifecycle events post-commit", async () => {
    const emitted = [];
    const service = new ProjectService({
      projectRepository: {
        archive: async (id) => ({
          projectId: id,
          organisationId: "org_1",
          isArchived: true,
        }),
        unArchive: async (id) => ({
          projectId: id,
          organisationId: "org_1",
          isArchived: false,
        }),
      },
      projectMemberRepository: {},
      sequelize: createMockSequelize(),
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const archived = await service.archiveProject("proj_1");
    assert.equal(archived.isArchived, true);
    assert.equal(emitted[0].event, PROJECT_EVENTS.ARCHIVED);

    const unarchived = await service.unArchiveProject("proj_1");
    assert.equal(unarchived.isArchived, false);
    assert.equal(emitted[1].event, PROJECT_EVENTS.UNARCHIVED);
  });

  it("deleteProject deletes project and emits event; throws NotFoundError when missing", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];

    const service = new ProjectService({
      projectRepository: {
        delete: async (id) => (id === "proj_1" ? 1 : 0),
      },
      projectMemberRepository: {},
      sequelize,
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const deleted = await service.deleteProject("proj_1");
    assert.equal(deleted, true);
    assert.equal(sequelize.tx.committed, true);
    assert.equal(emitted[0].event, PROJECT_EVENTS.DELETED);

    const sequelizeMissing = createMockSequelize();
    const missingService = new ProjectService({
      projectRepository: { delete: async () => 0 },
      projectMemberRepository: {},
      sequelize: sequelizeMissing,
    });
    await assert.rejects(
      () => missingService.deleteProject("missing"),
      NotFoundError,
    );
    assert.equal(sequelizeMissing.tx.rolledBack, true);
  });

  it("getProjectById and getAllProjects read without starting a transaction", async () => {
    let txCalled = false;
    const service = new ProjectService({
      projectRepository: {
        findById: async (id) => (id === "proj_1" ? { projectId: id } : null),
        findAll: async (where) => [{ projectId: "proj_1", ...where }],
      },
      projectMemberRepository: {},
      sequelize: {
        transaction: async () => {
          txCalled = true;
        },
      },
    });

    const project = await service.getProjectById("proj_1");
    assert.equal(project.projectId, "proj_1");
    const projects = await service.getAllProjects();
    assert.equal(projects.length, 1);
    assert.equal(txCalled, false);

    await assert.rejects(
      () => service.getProjectById("missing"),
      NotFoundError,
    );
  });

  it("getAllProjects(userId) scopes active projects to the user's organisations", async () => {
    const queriedOrgs = [];
    const service = new ProjectService({
      projectRepository: {
        findActiveByOrganisation: async (orgId) => {
          queriedOrgs.push(orgId);
          return [{ projectId: `proj_${orgId}`, organisationId: orgId }];
        },
      },
      projectMemberRepository: {},
      organisationRepository: {
        findAllForUser: async (userId) =>
          userId === "user_1"
            ? [{ orgId: "org_1" }, { orgId: "org_2" }, { orgId: "org_1" }]
            : [],
      },
      sequelize: createMockSequelize(),
    });

    const scoped = await service.getAllProjects("user_1");
    assert.deepEqual(queriedOrgs, ["org_1", "org_2"]);
    assert.equal(scoped.length, 2);

    const empty = await service.getAllProjects("user_none");
    assert.deepEqual(empty, []);
  });
});
