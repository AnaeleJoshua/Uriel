const BaseRepository = require("../../shared/repository/BaseRepository");

class OrganisationRepository extends BaseRepository {
  constructor(models) {
    super(models.Organisation);
    this.models = models;
  }

  async findByOrgId(orgId, options = {}) {
    return this.findOne({ orgId }, options);
  }

  async findAllForUser(userId, options = {}) {
    return this.model.findAll({
      attributes: ["orgId", "orgName", "description", "createdBy"],
      include: [{ model: this.models.User, where: { userId }, attributes: [] }],
      ...options,
    });
  }

  async updateOwner(orgId, ownerId, options = {}) {
    const [updatedRows] = await this.model.update(
      { ownerId },
      { where: { orgId }, ...options },
    );
    return updatedRows;
  }

  async deleteByOrgId(orgId, options = {}) {
    return this.model.destroy({
      where: { orgId },
      ...options,
    });
  }
}

module.exports = OrganisationRepository;
