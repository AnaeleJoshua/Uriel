const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const OrganisationRepository = require("../organisation.repository");

describe("OrganisationRepository (src/modules/organisations)", () => {
  it("findByOrgId queries by orgId", async () => {
    let capturedWhere = null;
    const repo = new OrganisationRepository({
      Organisation: {
        findOne: async ({ where }) => {
          capturedWhere = where;
          return { orgId: where.orgId, orgName: "Acme" };
        },
      },
      User: {},
    });

    const org = await repo.findByOrgId("org_1");
    assert.deepEqual(capturedWhere, { orgId: "org_1" });
    assert.equal(org.orgName, "Acme");
  });

  it("findAllForUser includes User filtered by userId with empty attributes", async () => {
    let capturedQuery = null;
    const userModel = { name: "User" };
    const repo = new OrganisationRepository({
      Organisation: {
        findAll: async (query) => {
          capturedQuery = query;
          return [{ orgId: "org_1" }];
        },
      },
      User: userModel,
    });

    const orgs = await repo.findAllForUser("u_1");
    assert.equal(orgs.length, 1);
    assert.deepEqual(capturedQuery.attributes, [
      "orgId",
      "orgName",
      "description",
      "createdBy",
    ]);
    assert.deepEqual(capturedQuery.include, [
      { model: userModel, where: { userId: "u_1" }, attributes: [] },
    ]);
  });

  it("deleteByOrgId destroys by orgId", async () => {
    let destroyedWhere = null;
    const repo = new OrganisationRepository({
      Organisation: {
        destroy: async ({ where }) => {
          destroyedWhere = where;
          return 1;
        },
      },
      User: {},
    });

    assert.equal(await repo.deleteByOrgId("org_1"), 1);
    assert.deepEqual(destroyedWhere, { orgId: "org_1" });
  });
});
