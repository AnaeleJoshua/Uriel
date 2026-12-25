const { AppError, NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const { TASK_STATUS } = require("./task.constants");
const TASK_EVENTS = require("./task.events");

class TaskService {
  constructor({
    taskRepository,
    taskAssignmentRepository,
    projectRepository,
    userRepository,
    sequelize,
    eventBus,
  }) {
    this.taskRepository = taskRepository;
    this.taskAssignmentRepository = taskAssignmentRepository;
    this.projectRepository = projectRepository;
    this.userRepository = userRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async createTask(projectId, userId, payload) {
    const task = await withTransaction(this.sequelize, async (transaction) => {
      const project = await this.projectRepository.findById(projectId, {
        attributes: ["projectId"],
        transaction,
      });
      if (!project) {
        throw new NotFoundError("Project not found");
      }

      return this.taskRepository.create(
        {
          title: payload.title,
          description: payload.description ?? null,
          status: payload.status || TASK_STATUS.TODO,
          dueDate: payload.dueDate ?? null,
          projectId,
          createdBy: userId,
        },
        { transaction },
      );
    });

    if (this.eventBus) {
      this.eventBus.emit(TASK_EVENTS.CREATED, task);
    }

    return task;
  }

  async getTaskById(taskId) {
    const task = await this.taskRepository.findByTaskId(taskId);
    if (!task) {
      throw new NotFoundError("Task not found");
    }
    return task;
  }

  async listProjectTasks(projectId, { status } = {}) {
    const project = await this.projectRepository.findById(projectId, {
      attributes: ["projectId"],
    });
    if (!project) {
      throw new NotFoundError("Project not found");
    }

    return this.taskRepository.findByProject(projectId, { status });
  }

  async updateTask(taskId, payload) {
    const { previousStatus, updatedTask } = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const existing = await this.taskRepository.findByTaskId(taskId, {
          transaction,
        });
        if (!existing) {
          throw new NotFoundError("Task not found");
        }

        const updated = await this.taskRepository.updateByTaskId(
          taskId,
          payload,
          { transaction },
        );

        return {
          previousStatus: existing.status,
          updatedTask: updated,
        };
      },
    );

    if (this.eventBus) {
      this.eventBus.emit(TASK_EVENTS.UPDATED, {
        taskId: updatedTask.taskId,
        projectId: updatedTask.projectId,
        changes: payload,
        task: updatedTask,
      });

      if (payload.status && payload.status !== previousStatus) {
        this.eventBus.emit(TASK_EVENTS.STATUS_CHANGED, {
          taskId: updatedTask.taskId,
          projectId: updatedTask.projectId,
          from: previousStatus,
          to: payload.status,
          task: updatedTask,
        });

        if (payload.status === TASK_STATUS.DONE) {
          this.eventBus.emit(TASK_EVENTS.COMPLETED, {
            taskId: updatedTask.taskId,
            projectId: updatedTask.projectId,
            task: updatedTask,
          });
        }
      }
    }

    return updatedTask;
  }

  async updateTaskStatus(taskId, status) {
    return this.updateTask(taskId, { status });
  }

  async assignTask(taskId, userId) {
    const { assignment, projectId } = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const task = await this.taskRepository.findByTaskId(taskId, {
          attributes: ["taskId", "projectId"],
          transaction,
        });
        if (!task) {
          throw new NotFoundError("Task not found");
        }

        const user = await this.userRepository.findOne(
          { userId },
          { attributes: ["userId"], transaction },
        );
        if (!user) {
          throw new NotFoundError("User not found");
        }

        const existing = await this.taskAssignmentRepository.findAssignment(
          taskId,
          userId,
          { transaction },
        );
        if (existing) {
          throw new AppError("User is already assigned to this task", 409);
        }

        const created = await this.taskAssignmentRepository.assignUser(
          taskId,
          userId,
          { transaction },
        );
        return { assignment: created, projectId: task.projectId };
      },
    );

    if (this.eventBus) {
      this.eventBus.emit(TASK_EVENTS.ASSIGNED, {
        taskId,
        projectId,
        userId,
        assignment,
      });
    }

    return assignment;
  }

  async unassignTask(taskId, userId) {
    const projectId = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const task = await this.taskRepository.findByTaskId(taskId, {
          attributes: ["taskId", "projectId"],
          transaction,
        });
        if (!task) {
          throw new NotFoundError("Task not found");
        }

        const removedCount = await this.taskAssignmentRepository.unassignUser(
          taskId,
          userId,
          { transaction },
        );
        if (!removedCount) {
          throw new NotFoundError("Task assignment not found");
        }

        return task.projectId;
      },
    );

    if (this.eventBus) {
      this.eventBus.emit(TASK_EVENTS.UNASSIGNED, {
        taskId,
        projectId,
        userId,
      });
    }

    return true;
  }

  async listTaskAssignees(taskId) {
    const task = await this.taskRepository.findByTaskId(taskId, {
      attributes: ["taskId"],
    });
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    return this.taskAssignmentRepository.listAssignees(taskId);
  }

  async deleteTask(taskId) {
    const projectId = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const task = await this.taskRepository.findByTaskId(taskId, {
          attributes: ["taskId", "projectId"],
          transaction,
        });
        if (!task) {
          throw new NotFoundError("Task not found");
        }

        await this.taskRepository.deleteByTaskId(taskId, { transaction });
        return task.projectId;
      },
    );

    if (this.eventBus) {
      this.eventBus.emit(TASK_EVENTS.DELETED, { taskId, projectId });
    }

    return true;
  }
}

module.exports = TaskService;
