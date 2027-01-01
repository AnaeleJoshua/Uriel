const BaseRepository = require("../../shared/repository/BaseRepository");

class ProjectMemberRepository extends BaseRepository {
  constructor(models) {
    super(models.ProjectMember);
    this.models = models;
  }

  async findById(projectMemberId, options = {}) {
    return this.findOne({ id: projectMemberId }, options);
  }

  async findActiveMembership(projectId, userId, options = {}) {
    return this.findOne({ projectId, userId, isActive: true }, options);
  }

  async findMembership(projectId, userId, options = {}) {
    return this.findOne({ projectId, userId }, options);
  }

  async listActiveMembers(projectId, options = {}) {
    const include = this.models?.User
      ? [
          {
            model: this.models.User,
            as: "user",
            attributes: ["userId", "firstName", "lastName", "email"],
          },
        ]
      : undefined;

    return this.model.findAll({
      where: { projectId, isActive: true },
      ...(include ? { include } : {}),
      ...options,
    });
  }

  async listProjectIdsForUser(userId, options = {}) {
    const rows = await this.model.findAll({
      where: { userId, isActive: true },
      attributes: ["projectId"],
      ...options,
    });
    return [...new Set(rows.map((row) => row.projectId))];
  }

  async countActiveOwners(projectId, options = {}) {
    return this.model.count({
      where: { projectId, role: "owner", isActive: true },
      ...options,
    });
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
