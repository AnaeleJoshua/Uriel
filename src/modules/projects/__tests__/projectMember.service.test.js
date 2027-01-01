const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const ProjectMemberService = require("../projectMember.service");
const ProjectService = require("../project.service");
const PROJECT_EVENTS = require("../project.events");
const {
  resolveProjectAccess,
} = require("../../../shared/middleware/projectAccess");
const { ORG_ROLES } = require("../../../shared/constants/roles");
const { AppError, NotFoundError } = require("../../../shared/errors");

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

describe("Phase 5B.2 & 5B.3: ProjectMemberService & hybrid RBAC (ADR-002)", () => {
  it("resolveProjectAccess enforces org membership and hybrid project RBAC", async () => {
    const memberships = {
      outsider: null,
      admin: { userId: "admin", orgId: "org_1", role: ORG_ROLES.ADMIN },
      userNoProj: { userId: "userNoProj", orgId: "org_1", role: ORG_ROLES.USER },
      userMember: { userId: "userMember", orgId: "org_1", role: ORG_ROLES.USER },
      userLead: { userId: "userLead", orgId: "org_1", role: ORG_ROLES.USER },
    };
    const projectMembers = {
      userMember: { id: "pm_1", projectId: "proj_1", userId: "userMember", role: "member", isActive: true },
      userLead: { id: "pm_2", projectId: "proj_1", userId: "userLead", role: "lead", isActive: true },
    };
    const membershipRepository = {
      findMembership: async (userId) => memberships[userId] || null,
    };
    const projectMemberRepository = {
      findActiveMembership: async (_pid, userId) => projectMembers[userId] || null,
    };

    const outsider = await resolveProjectAccess({
      userId: "outsider",
      organisationId: "org_1",
      projectId: "proj_1",
      membershipRepository,
      projectMemberRepository,
    });
    assert.equal(outsider.allowed, false);

    const admin = await resolveProjectAccess({
      userId: "admin",
      organisationId: "org_1",
      projectId: "proj_1",
      membershipRepository,
      projectMemberRepository,
    });
    assert.equal(admin.allowed, true);
    assert.equal(admin.canManageMembers, true);

    const userNoProj = await resolveProjectAccess({
      userId: "userNoProj",
      organisationId: "org_1",
      projectId: "proj_1",
      membershipRepository,
      projectMemberRepository,
    });
    assert.equal(userNoProj.allowed, false);

    const userMember = await resolveProjectAccess({
      userId: "userMember",
      organisationId: "org_1",
      projectId: "proj_1",
      membershipRepository,
      projectMemberRepository,
    });
    assert.equal(userMember.allowed, true);
    assert.equal(userMember.canManageMembers, false);

    const userLead = await resolveProjectAccess({
      userId: "userLead",
      organisationId: "org_1",
      projectId: "proj_1",
      membershipRepository,
      projectMemberRepository,
    });
    assert.equal(userLead.allowed, true);
    assert.equal(userLead.canManageMembers, true);
  });

  it("ProjectMemberService validates org membership, reactivates soft-deleted members, and protects last owner", async () => {
    const emitted = [];
    const members = new Map([
      [
        "u_owner",
        { id: "pm_1", projectId: "proj_1", userId: "u_owner", role: "owner", isActive: true },
      ],
      [
        "u_removed",
        { id: "pm_2", projectId: "proj_1", userId: "u_removed", role: "member", isActive: false },
      ],
    ]);

    const service = new ProjectMemberService({
      projectRepository: {
        findById: async (id) =>
          id === "proj_1" ? { projectId: "proj_1", organisationId: "org_1" } : null,
      },
      userRepository: {
        findOne: async ({ userId }) =>
          userId === "u_missing" ? null : { userId },
      },
      membershipRepository: {
        findMembership: async (userId, orgId) =>
          orgId === "org_1" && userId !== "u_outsider"
            ? { userId, orgId, role: "user" }
            : null,
      },
      projectMemberRepository: {
        listActiveMembers: async () =>
          [...members.values()].filter((m) => m.isActive),
        findMembership: async (_pid, userId) => members.get(userId) || null,
        findActiveMembership: async (_pid, userId) => {
          const m = members.get(userId);
          return m?.isActive ? m : null;
        },
        countActiveOwners: async () =>
          [...members.values()].filter((m) => m.isActive && m.role === "owner")
            .length,
        create: async (data) => {
          const created = { id: "pm_new", ...data };
          members.set(data.userId, created);
          return created;
        },
        update: async (id, data) => {
          for (const m of members.values()) {
            if (m.id === id) {
              Object.assign(m, data);
              return m;
            }
          }
          return null;
        },
        softDelete: async (id, removedBy) => {
          for (const m of members.values()) {
            if (m.id === id) {
              m.isActive = false;
              m.removedBy = removedBy;
              return [1];
            }
          }
          return [0];
        },
      },
      sequelize: createMockSequelize(),
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
    });

    // Rejects user outside parent org
    await assert.rejects(
      () => service.addMember("org_1", "proj_1", { userId: "u_outsider" }),
      (err) => err instanceof AppError && err.statusCode === 400,
    );

    // Rejects cross-org project lookup
    await assert.rejects(
      () => service.listMembers("org_other", "proj_1"),
      NotFoundError,
    );

    // Reactivates previously soft-deleted member
    const reactivated = await service.addMember("org_1", "proj_1", {
      userId: "u_removed",
      role: "lead",
    });
    assert.equal(reactivated.isActive, true);
    assert.equal(reactivated.role, "lead");
    assert.equal(emitted[0].event, PROJECT_EVENTS.MEMBER_ADDED);

    // Blocks duplicate active member
    await assert.rejects(
      () => service.addMember("org_1", "proj_1", { userId: "u_removed" }),
      (err) => err instanceof AppError && err.statusCode === 409,
    );

    // Protects last active owner from demotion or removal
    await assert.rejects(
      () => service.updateMemberRole("org_1", "proj_1", "u_owner", "member"),
      (err) => err instanceof AppError && err.statusCode === 400,
    );
    await assert.rejects(
      () => service.removeMember("org_1", "proj_1", "u_owner", "u_owner"),
      (err) => err instanceof AppError && err.statusCode === 400,
    );

    // Removes non-owner member and emits MEMBER_REMOVED
    await service.removeMember("org_1", "proj_1", "u_removed", "u_owner");
    assert.equal(emitted[1].event, PROJECT_EVENTS.MEMBER_REMOVED);
    assert.equal(members.get("u_removed").isActive, false);
  });

  it("ProjectService.getAllProjects applies hybrid RBAC filtering per org role", async () => {
    const allOrgProjects = [
      { projectId: "proj_1", organisationId: "org_1" },
      { projectId: "proj_2", organisationId: "org_1" },
    ];
    const makeService = (role, memberProjectIds) =>
      new ProjectService({
        organisationRepository: {
          findAllForUser: async () => [{ orgId: "org_1" }],
        },
        projectRepository: {
          findActiveByOrganisation: async () => allOrgProjects,
        },
        membershipRepository: {
          findMembership: async () => ({ role }),
        },
        projectMemberRepository: {
          listProjectIdsForUser: async () => memberProjectIds,
        },
        sequelize: createMockSequelize(),
      });

    const ownerProjects = await makeService(ORG_ROLES.OWNER, []).getAllProjects("u_1");
    assert.equal(ownerProjects.length, 2);

    const memberProjects = await makeService(ORG_ROLES.USER, ["proj_2"]).getAllProjects("u_2");
    assert.deepEqual(
      memberProjects.map((p) => p.projectId),
      ["proj_2"],
    );
  });
});
