const BaseRepository = require("../../shared/repository/BaseRepository");

class TaskAssignmentRepository extends BaseRepository {
  constructor(models) {
    super(models.TaskAssignment);
    this.models = models;
  }

  async findAssignment(taskId, userId, options = {}) {
    return this.findOne({ taskId, userId }, options);
  }

  async assignUser(taskId, userId, options = {}) {
    return this.create({ taskId, userId }, options);
  }

  async unassignUser(taskId, userId, options = {}) {
    return this.model.destroy({
      where: { taskId, userId },
      ...options,
    });
  }

  async listAssignees(taskId, options = {}) {
    return this.model.findAll({
      where: { taskId },
      include: [
        {
          model: this.models.User,
          as: "user",
          attributes: ["userId", "firstName", "lastName", "email"],
        },
      ],
      ...options,
    });
  }
}

module.exports = TaskAssignmentRepository;
