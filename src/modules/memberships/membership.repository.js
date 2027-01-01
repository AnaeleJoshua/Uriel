const BaseRepository = require("../../shared/repository/BaseRepository");

class MembershipRepository extends BaseRepository {
  constructor(models) {
    super(models.UserOrganisation);
    this.models = models;
  }

  async findMembership(userId, orgId, options = {}) {
    return this.findOne(
      { userId, orgId },
      {
        attributes: ["userId", "orgId", "role"],
        ...options,
      },
    );
  }

  async addMember({ userId, orgId, role }, options = {}) {
    return this.create({ userId, orgId, role }, options);
  }

  async removeMember(userId, orgId, options = {}) {
    return this.model.destroy({
      where: { userId, orgId },
      ...options,
    });
  }

  async updateRole(userId, orgId, role, options = {}) {
    return this.model.update(
      { role },
      {
        where: { userId, orgId },
        ...options,
      },
    );
  }

  async listUserOrgIds(userId, options = {}) {
    const rows = await this.model.findAll({
      where: { userId },
      attributes: ["orgId"],
      ...options,
    });
    return [...new Set(rows.map((row) => row.orgId))];
  }

  async shareOrganisation(userA, userB, options = {}) {
    if (!userA || !userB || String(userA) === String(userB)) {
      return false;
    }
    const orgIdsA = await this.listUserOrgIds(userA, options);
    if (orgIdsA.length === 0) {
      return false;
    }
    const orgIdsB = await this.listUserOrgIds(userB, options);
    const setA = new Set(orgIdsA);
    return orgIdsB.some((orgId) => setA.has(orgId));
  }

  async listOrganisationUsers(orgId, options = {}) {
    return this.models.User.findAll({
      attributes: ["userId", "firstName", "lastName", "email"],
      include: [
        {
          model: this.models.Organisation,
          as: "organisations",
          where: { orgId },
          attributes: [],
        },
      ],
      ...options,
    });
  }
}

module.exports = MembershipRepository;
