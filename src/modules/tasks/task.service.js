const {
  AppError,
  ForbiddenError,
  NotFoundError,
} = require("../../shared/errors");
const {
  resolveProjectAccess,
} = require("../../shared/middleware/projectAccess");
const withTransaction = require("../../shared/utils/withTransaction");
const { TASK_STATUS } = require("./task.constants");
const TASK_EVENTS = require("./task.events");

class TaskService {
  constructor({
    taskRepository,
    taskAssignmentRepository,
    projectRepository,
    userRepository,
    membershipRepository,
    projectMemberRepository,
    sequelize,
    eventBus,
  }) {
    this.taskRepository = taskRepository;
    this.taskAssignmentRepository = taskAssignmentRepository;
    this.projectRepository = projectRepository;
    this.userRepository = userRepository;
    this.membershipRepository = membershipRepository;
    this.projectMemberRepository = projectMemberRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async _ensureProjectAccess(projectId, userId, transaction) {
    const project = await this.projectRepository.findById(projectId, {
      attributes: ["projectId", "organisationId"],
      ...(transaction ? { transaction } : {}),
    });
    if (!project) {
      throw new NotFoundError("Project not found");
    }

    if (this.membershipRepository) {
      const access = await resolveProjectAccess({
        userId,
        organisationId: project.organisationId,
        projectId: project.projectId,
        membershipRepository: this.membershipRepository,
        projectMemberRepository: this.projectMemberRepository,
        transaction,
      });
      if (!access.allowed) {
        throw new ForbiddenError(access.reason);
      }
    }

    return project;
  }

  async _ensureTaskAccess(taskId, userId, transaction) {
    const task = await this.taskRepository.findByTaskId(
      taskId,
      transaction ? { transaction } : undefined,
    );
    if (!task) {
      throw new NotFoundError("Task not found");
    }

    const project = await this._ensureProjectAccess(
      task.projectId,
      userId,
      transaction,
    );

    return { task, project };
  }

  async createTask(projectId, userId, payload) {
    const task = await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectAccess(projectId, userId, transaction);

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

  async getTaskById(taskId, userId) {
    const { task } = await this._ensureTaskAccess(taskId, userId);
    return task;
  }

  async listProjectTasks(projectId, { status } = {}, userId) {
    await this._ensureProjectAccess(projectId, userId);
    return this.taskRepository.findByProject(projectId, { status });
  }

  async updateTask(taskId, payload, userId) {
    const { previousStatus, updatedTask } = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const { task: existing } = await this._ensureTaskAccess(
          taskId,
          userId,
          transaction,
        );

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

  async updateTaskStatus(taskId, status, userId) {
    return this.updateTask(taskId, { status }, userId);
  }

  async assignTask(taskId, userId, actorUserId) {
    const { assignment, projectId } = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const { task, project } = await this._ensureTaskAccess(
          taskId,
          actorUserId,
          transaction,
        );

        const user = await this.userRepository.findOne(
          { userId },
          { attributes: ["userId"], transaction },
        );
        if (!user) {
          throw new NotFoundError("User not found");
        }

        if (this.membershipRepository && project.organisationId) {
          const assigneeMembership =
            await this.membershipRepository.findMembership(
              userId,
              project.organisationId,
              { transaction },
            );
          if (!assigneeMembership) {
            throw new AppError(
              "Assignee must be a member of the project's organisation",
              400,
            );
          }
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

  async unassignTask(taskId, userId, actorUserId) {
    const projectId = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const { task } = await this._ensureTaskAccess(
          taskId,
          actorUserId,
          transaction,
        );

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

  async listTaskAssignees(taskId, userId) {
    await this._ensureTaskAccess(taskId, userId);
    return this.taskAssignmentRepository.listAssignees(taskId);
  }

  async deleteTask(taskId, userId) {
    const projectId = await withTransaction(
      this.sequelize,
      async (transaction) => {
        const { task } = await this._ensureTaskAccess(
          taskId,
          userId,
          transaction,
        );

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
