const dbInitialization = require("../../models/modelInit");

class OrganisationRepo {
  constructor(models) {
    this.Organisation = models.Organisation;
  }
  async createOrganisation(data, options = {}) {
    return this.Organisation.create(data, options);
  }

  async findById(orgId, options = {}) {
    return this.Organisation.findOne({
      where: { id: orgId },
      ...options,
    });
  }

  async findAll(where = {}, options = {}) {
    return this.Organisation.findAll({
      where,
      ...options,
    });
  }

  async update(orgId, data, options = {}) {
    const [_, [organisation]] = await this.Organisation.update(data, {
      where: { id: orgId },
      returning: true, // Postgres
      ...options,
    });

    return organisation;
  }

  async delete(orgId, options = {}) {
    return this.UOrganisation.destroy({
      where: { id: userId },
      ...options,
    });
  }
}

module.exports = async () => {
  const { models } = await dbInitialization;
  return new OrganisationRepo(models);
};
