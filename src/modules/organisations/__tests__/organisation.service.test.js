const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const OrganisationService = require("../organisation.service");
const ORGANISATION_EVENTS = require("../organisation.events");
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
});
