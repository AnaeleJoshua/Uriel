const BaseRepository = require("../../shared/repository/BaseRepository");

class TaskRepository extends BaseRepository {
  constructor(models) {
    super(models.Task);
    this.models = models;
  }

  async findByTaskId(taskId, options = {}) {
    return this.findOne({ taskId }, options);
  }

  async findByProject(projectId, { status, ...options } = {}) {
    const where = { projectId };
    if (status) {
      where.status = status;
    }
    return this.findAll(where, options);
  }

  async updateByTaskId(taskId, data, options = {}) {
    const [, rows] = await this.model.update(data, {
      where: { taskId },
      returning: true,
      ...options,
    });
    return rows?.[0] || null;
  }

  async deleteByTaskId(taskId, options = {}) {
    return this.model.destroy({
      where: { taskId },
      ...options,
    });
  }
}

module.exports = TaskRepository;
