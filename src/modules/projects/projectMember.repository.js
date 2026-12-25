const BaseRepository = require("../../shared/repository/BaseRepository");

class ProjectMemberRepository extends BaseRepository {
  constructor(models) {
    super(models.ProjectMember);
    this.models = models;
  }

  async findById(projectMemberId, options = {}) {
    return this.findOne({ id: projectMemberId }, options);
  }

  async update(projectMemberId, data, options = {}) {
    const [, rows] = await this.model.update(data, {
      where: { id: projectMemberId },
      returning: true, // Postgres
      ...options,
    });
    return rows?.[0] || null;
  }

  async softDelete(projectMemberId, removedById, options = {}) {
    return this.model.update(
      { isActive: false, removedAt: new Date(), removedBy: removedById },
      {
        where: { id: projectMemberId },
        ...options,
      },
    );
  }
}

module.exports = ProjectMemberRepository;
