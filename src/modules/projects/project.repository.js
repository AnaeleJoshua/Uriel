const BaseRepository = require("../../shared/repository/BaseRepository");

class ProjectRepository extends BaseRepository {
  constructor(models) {
    super(models.Project);
    this.models = models;
  }

  async findById(projectId, options = {}) {
    return this.findOne({ projectId }, options);
  }

  async findActiveByOrganisation(organisationId, options = {}) {
    return this.findAll({ organisationId, isArchived: false }, options);
  }

  async update(projectId, data, options = {}) {
    const [, rows] = await this.model.update(data, {
      where: { projectId },
      returning: true, // Postgres
      ...options,
    });
    return rows?.[0] || null;
  }

  async archive(projectId, options = {}) {
    return this.update(projectId, { isArchived: true }, options);
  }

  async unArchive(projectId, options = {}) {
    return this.update(projectId, { isArchived: false }, options);
  }

  async delete(projectId, options = {}) {
    return this.model.destroy({
      where: { projectId },
      ...options,
    });
  }

  async restoreProject(projectId, options = {}) {
    return this.model.restore({
      where: { projectId },
      ...options,
    });
  }
}

module.exports = ProjectRepository;
