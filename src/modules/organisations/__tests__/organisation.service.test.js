const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const OrganisationService = require("../organisation.service");
const ORGANISATION_EVENTS = require("../organisation.events");
const { ORG_ROLES } = require("../../../shared/constants/roles");
const {
  AppError,
  ForbiddenError,
  NotFoundError,
} = require("../../../shared/errors");

function createMockSequelize() {
  const transactions = [];
  return {
    get tx() {
      return transactions[transactions.length - 1];
    },
    transactions,
    async transaction() {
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
      transactions.push(tx);
      return tx;
    },
  };
}

describe("OrganisationService (src/modules/organisations)", () => {
  it("getOrganisationById returns organisation without starting a transaction", async () => {
    let txCalled = false;
    const service = new OrganisationService({
      organisationRepository: {
        findByOrgId: async (orgId) => ({
          toJSON: () => ({ orgId, orgName: "Acme", description: "Desc" }),
        }),
      },
      sequelize: {
        transaction: async () => {
          txCalled = true;
        },
      },
    });

    const org = await service.getOrganisationById("org_1");
    assert.equal(txCalled, false);
    assert.equal(org.orgId, "org_1");
    assert.equal(org.orgName, "Acme");
  });

  it("getOrganisationById throws NotFoundError when missing", async () => {
    const service = new OrganisationService({
      organisationRepository: { findByOrgId: async () => null },
    });

    await assert.rejects(
      () => service.getOrganisationById("missing"),
      NotFoundError,
    );
  });

  it("createOrganisation creates org + owner membership in transaction and emits event post-commit", async () => {
    const sequelize = createMockSequelize();
    const addedMemberships = [];
    const emitted = [];

    const service = new OrganisationService({
      userRepository: {
        findOne: async () => ({
          userId: "u_1",
          firstName: "Ada",
          lastName: "Lovelace",
        }),
      },
      organisationRepository: {
        create: async (data) => ({ orgId: "org_new", ...data }),
      },
      membershipRepository: {
        addMember: async (data) => {
          addedMemberships.push(data);
          return data;
        },
      },
      sequelize,
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    const created = await service.createOrganisation("u_1", {
      orgName: "Analytical",
      description: "Engine",
    });

    assert.equal(sequelize.tx.committed, true);
    assert.equal(created.orgId, "org_new");
    assert.deepEqual(addedMemberships, [
      { userId: "u_1", orgId: "org_new", role: ORG_ROLES.OWNER },
    ]);
    assert.equal(emitted[0].event, ORGANISATION_EVENTS.CREATED);
  });

  it("transferOwnership promotes new owner, demotes old owner, and emits event post-commit", async () => {
    const sequelize = createMockSequelize();
    const roleUpdates = [];
    let ownerUpdatedTo = null;
    const emitted = [];

    const service = new OrganisationService({
      organisationRepository: {
        findByOrgId: async (orgId) =>
          orgId === "org_1" ? { orgId, ownerId: "u_owner" } : null,
        updateOwner: async (_orgId, newOwnerId) => {
          ownerUpdatedTo = newOwnerId;
          return 1;
        },
      },
      membershipRepository: {
        findMembership: async (userId, orgId) =>
          orgId === "org_1" && userId === "u_member"
            ? { userId, orgId, role: ORG_ROLES.USER }
            : null,
        updateRole: async (userId, orgId, role) => {
          roleUpdates.push({ userId, orgId, role });
          return 1;
        },
      },
      sequelize,
      eventBus: {
        emit: (event, payload) => emitted.push({ event, payload }),
      },
    });

    await assert.rejects(
      () => service.transferOwnership("org_1", "u_owner", "u_owner"),
      (err) => err instanceof AppError && err.statusCode === 400,
    );
    await assert.rejects(
      () => service.transferOwnership("missing", "u_owner", "u_member"),
      NotFoundError,
    );
    await assert.rejects(
      () => service.transferOwnership("org_1", "u_not_owner", "u_member"),
      ForbiddenError,
    );
    await assert.rejects(
      () => service.transferOwnership("org_1", "u_owner", "u_outsider"),
      NotFoundError,
    );

    const res = await service.transferOwnership("org_1", "u_owner", "u_member");
    assert.equal(sequelize.tx.committed, true);
    assert.equal(ownerUpdatedTo, "u_member");
    assert.deepEqual(roleUpdates, [
      { userId: "u_owner", orgId: "org_1", role: ORG_ROLES.ADMIN },
      { userId: "u_member", orgId: "org_1", role: ORG_ROLES.OWNER },
    ]);
    assert.deepEqual(res, {
      orgId: "org_1",
      previousOwnerId: "u_owner",
      ownerId: "u_member",
    });
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, ORGANISATION_EVENTS.OWNERSHIP_TRANSFERRED);
  });
});
