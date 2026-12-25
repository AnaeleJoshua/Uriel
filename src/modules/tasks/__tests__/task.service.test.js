const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const TaskService = require("../task.service");
const { TASK_STATUS } = require("../task.constants");
const TASK_EVENTS = require("../task.events");
const { AppError, NotFoundError } = require("../../../shared/errors");

function createMockSequelize() {
  const tx = {
    finished: false,
    committed: false,
    rolledBack: false,
    async commit() {
      this.committed = true;
      this.finished = true;
    },
    async rollback() {
      this.rolledBack = true;
      this.finished = true;
    },
  };
  return {
    tx,
    async transaction() {
      return tx;
    },
  };
}

describe("TaskService (src/modules/tasks)", () => {
  it("createTask verifies project, creates task, and emits CREATED post-commit", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];

    const service = new TaskService({
      projectRepository: {
        findById: async (id) => (id === "proj_1" ? { projectId: id } : null),
      },
      taskRepository: {
        create: async (data) => ({ taskId: "task_1", ...data }),
      },
      taskAssignmentRepository: {},
      userRepository: {},
      sequelize,
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
    });

    const created = await service.createTask("proj_1", "user_1", {
      title: "Build task module",
    });

    assert.equal(sequelize.tx.committed, true);
    assert.equal(created.taskId, "task_1");
    assert.equal(created.status, TASK_STATUS.TODO);
    assert.equal(created.createdBy, "user_1");
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].event, TASK_EVENTS.CREATED);

    const missingTx = createMockSequelize();
    const missingService = new TaskService({
      projectRepository: { findById: async () => null },
      taskRepository: {},
      taskAssignmentRepository: {},
      userRepository: {},
      sequelize: missingTx,
    });
    await assert.rejects(
      () => missingService.createTask("missing", "user_1", { title: "X" }),
      NotFoundError,
    );
    assert.equal(missingTx.tx.rolledBack, true);
  });

  it("updateTaskStatus emits UPDATED, STATUS_CHANGED, and COMPLETED when transitioning to done", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];
    const existingTask = {
      taskId: "task_1",
      projectId: "proj_1",
      status: TASK_STATUS.IN_PROGRESS,
    };

    const service = new TaskService({
      taskRepository: {
        findByTaskId: async () => existingTask,
        updateByTaskId: async (id, data) => ({ ...existingTask, ...data }),
      },
      taskAssignmentRepository: {},
      projectRepository: {},
      userRepository: {},
      sequelize,
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
    });

    const updated = await service.updateTaskStatus("task_1", TASK_STATUS.DONE);
    assert.equal(sequelize.tx.committed, true);
    assert.equal(updated.status, TASK_STATUS.DONE);
    assert.deepEqual(
      emitted.map((e) => e.event),
      [TASK_EVENTS.UPDATED, TASK_EVENTS.STATUS_CHANGED, TASK_EVENTS.COMPLETED],
    );
  });

  it("assignTask checks duplicates and emits ASSIGNED post-commit; unassignTask removes assignment", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];
    let assigned = false;

    const service = new TaskService({
      taskRepository: {
        findByTaskId: async () => ({ taskId: "task_1", projectId: "proj_1" }),
      },
      userRepository: {
        findOne: async () => ({ userId: "user_2" }),
      },
      taskAssignmentRepository: {
        findAssignment: async () =>
          assigned ? { taskId: "task_1", userId: "user_2" } : null,
        assignUser: async (taskId, userId) => {
          assigned = true;
          return { taskAssignmentId: "ta_1", taskId, userId };
        },
        unassignUser: async () => {
          if (!assigned) return 0;
          assigned = false;
          return 1;
        },
      },
      projectRepository: {},
      sequelize,
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
    });

    const assignment = await service.assignTask("task_1", "user_2");
    assert.equal(assignment.taskAssignmentId, "ta_1");
    assert.equal(emitted[0].event, TASK_EVENTS.ASSIGNED);

    await assert.rejects(
      () => service.assignTask("task_1", "user_2"),
      (err) => err instanceof AppError && err.statusCode === 409,
    );

    await service.unassignTask("task_1", "user_2");
    assert.equal(emitted[1].event, TASK_EVENTS.UNASSIGNED);

    await assert.rejects(
      () => service.unassignTask("task_1", "user_2"),
      NotFoundError,
    );
  });

  it("listProjectTasks and getTaskById read without starting a transaction", async () => {
    let txCalled = false;
    const service = new TaskService({
      projectRepository: {
        findById: async (id) => (id === "proj_1" ? { projectId: id } : null),
      },
      taskRepository: {
        findByProject: async (projectId, { status }) => [
          { taskId: "task_1", projectId, status: status || TASK_STATUS.TODO },
        ],
        findByTaskId: async (id) => (id === "task_1" ? { taskId: id } : null),
      },
      taskAssignmentRepository: {},
      userRepository: {},
      sequelize: {
        transaction: async () => {
          txCalled = true;
        },
      },
    });

    const tasks = await service.listProjectTasks("proj_1", {
      status: TASK_STATUS.IN_PROGRESS,
    });
    assert.equal(tasks.length, 1);
    assert.equal(tasks[0].status, TASK_STATUS.IN_PROGRESS);
    assert.equal((await service.getTaskById("task_1")).taskId, "task_1");
    assert.equal(txCalled, false);

    await assert.rejects(() => service.getTaskById("missing"), NotFoundError);
  });

  it("deleteTask deletes task and emits DELETED with projectId; throws 404 when missing", async () => {
    const sequelize = createMockSequelize();
    const emitted = [];

    const service = new TaskService({
      taskRepository: {
        findByTaskId: async (id) =>
          id === "task_1" ? { taskId: id, projectId: "proj_1" } : null,
        deleteByTaskId: async () => 1,
      },
      taskAssignmentRepository: {},
      projectRepository: {},
      userRepository: {},
      sequelize,
      eventBus: { emit: (event, payload) => emitted.push({ event, payload }) },
    });

    assert.equal(await service.deleteTask("task_1"), true);
    assert.equal(sequelize.tx.committed, true);
    assert.deepEqual(emitted[0], {
      event: TASK_EVENTS.DELETED,
      payload: { taskId: "task_1", projectId: "proj_1" },
    });

    await assert.rejects(() => service.deleteTask("missing"), NotFoundError);
  });
});
