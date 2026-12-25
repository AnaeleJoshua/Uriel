const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const MembershipService = require("../membership.service");
const MEMBERSHIP_EVENTS = require("../membership.events");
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

describe("MembershipService (src/modules/memberships)", () => {
  it("addUser adds member with USER role and emits event post-commit", async () => {
    const sequelize = createMockSequelize();
    const added = [];
    const emitted = [];

    const service = new MembershipService({
      organisationRepository: { findByOrgId: async () => ({ orgId: "org_1" }) },
      userRepository: { findOne: async () => ({ userId: "u_2" }) },
      membershipRepository: {
        findMembership: async () => null,
        addMember: async (data) => added.push(data),
      },
      sequelize,
      eventBus: { emit: (e, p) => emitted.push({ e, p }) },
    });

    await service.addUser("org_1", "u_2");
    assert.equal(sequelize.tx.committed, true);
    assert.deepEqual(added, [
      { userId: "u_2", orgId: "org_1", role: ORG_ROLES.USER },
    ]);
    assert.equal(emitted[0].e, MEMBERSHIP_EVENTS.USER_ADDED);
  });

  it("removeUser blocks removing organisation owner", async () => {
    const sequelize = createMockSequelize();
    const service = new MembershipService({
      organisationRepository: {
        findByOrgId: async () => ({ orgId: "org_1", ownerId: "u_owner" }),
      },
      membershipRepository: {
        findMembership: async () => ({
          userId: "u_owner",
          orgId: "org_1",
          role: ORG_ROLES.OWNER,
        }),
      },
      sequelize,
    });

    await assert.rejects(
      () => service.removeUser("org_1", "u_owner"),
      (err) => err instanceof AppError && err.statusCode === 400,
    );
    assert.equal(sequelize.tx.rolledBack, true);
  });

  it("assignAdmin promotes user and removeAdmin demotes admin", async () => {
    const sequelize = createMockSequelize();
    let currentRole = ORG_ROLES.USER;
    const emitted = [];

    const service = new MembershipService({
      organisationRepository: { findByOrgId: async () => ({ orgId: "org_1" }) },
      membershipRepository: {
        findMembership: async () => ({
          userId: "u_2",
          orgId: "org_1",
          role: currentRole,
        }),
        updateRole: async (userId, orgId, role) => {
          currentRole = role;
        },
      },
      sequelize,
      eventBus: { emit: (e, p) => emitted.push({ e, p }) },
    });

    await service.assignAdmin("org_1", "u_2");
    assert.equal(currentRole, ORG_ROLES.ADMIN);
    assert.equal(emitted[0].e, MEMBERSHIP_EVENTS.ADMIN_ASSIGNED);

    await service.removeAdmin("org_1", "u_2");
    assert.equal(currentRole, ORG_ROLES.USER);
    assert.equal(emitted[1].e, MEMBERSHIP_EVENTS.ADMIN_REMOVED);
  });

  it("getOrganisationUsers throws NotFoundError when no users found", async () => {
    const service = new MembershipService({
      membershipRepository: { listOrganisationUsers: async () => [] },
    });

    await assert.rejects(
      () => service.getOrganisationUsers("org_1"),
      NotFoundError,
    );
  });
});
