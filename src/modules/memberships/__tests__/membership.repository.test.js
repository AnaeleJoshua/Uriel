const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const MembershipRepository = require("../membership.repository");

describe("MembershipRepository (src/modules/memberships)", () => {
  it("findMembership selects userId, orgId, and role", async () => {
    let capturedQuery = null;
    const repo = new MembershipRepository({
      UserOrganisation: {
        findOne: async (query) => {
          capturedQuery = query;
          return { userId: "u_1", orgId: "org_1", role: "admin" };
        },
      },
    });

    const membership = await repo.findMembership("u_1", "org_1");
    assert.deepEqual(capturedQuery.where, { userId: "u_1", orgId: "org_1" });
    assert.deepEqual(capturedQuery.attributes, ["userId", "orgId", "role"]);
    assert.equal(membership.role, "admin");
  });

  it("addMember, updateRole, and removeMember delegate to UserOrganisation model", async () => {
    const calls = [];
    const repo = new MembershipRepository({
      UserOrganisation: {
        create: async (payload) => {
          calls.push(["create", payload]);
          return payload;
        },
        update: async (values, opts) => {
          calls.push(["update", values, opts]);
          return [1];
        },
        destroy: async (opts) => {
          calls.push(["destroy", opts]);
          return 1;
        },
      },
    });

    await repo.addMember({ userId: "u_1", orgId: "org_1", role: "user" });
    await repo.updateRole("u_1", "org_1", "admin");
    await repo.removeMember("u_1", "org_1");

    assert.deepEqual(calls[0], [
      "create",
      { userId: "u_1", orgId: "org_1", role: "user" },
    ]);
    assert.deepEqual(calls[1][0], "update");
    assert.deepEqual(calls[1][1], { role: "admin" });
    assert.deepEqual(calls[1][2].where, { userId: "u_1", orgId: "org_1" });
    assert.deepEqual(calls[2][0], "destroy");
    assert.deepEqual(calls[2][1].where, { userId: "u_1", orgId: "org_1" });
  });

  it("listOrganisationUsers queries User with organisations alias", async () => {
    let capturedQuery = null;
    const orgModel = { name: "Organisation" };
    const repo = new MembershipRepository({
      UserOrganisation: {},
      Organisation: orgModel,
      User: {
        findAll: async (query) => {
          capturedQuery = query;
          return [{ userId: "u_1" }];
        },
      },
    });

    const users = await repo.listOrganisationUsers("org_1");
    assert.equal(users.length, 1);
    assert.deepEqual(capturedQuery.attributes, [
      "userId",
      "firstName",
      "lastName",
      "email",
    ]);
    assert.deepEqual(capturedQuery.include, [
      {
        model: orgModel,
        as: "organisations",
        where: { orgId: "org_1" },
        attributes: [],
      },
    ]);
  });
});
