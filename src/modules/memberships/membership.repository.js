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
