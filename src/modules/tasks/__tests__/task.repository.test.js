const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const TaskRepository = require("../task.repository");
const TaskAssignmentRepository = require("../taskAssignment.repository");

describe("TaskRepository & TaskAssignmentRepository (src/modules/tasks)", () => {
  it("TaskRepository findByTaskId, findByProject, updateByTaskId, deleteByTaskId", async () => {
    const calls = [];
    const repo = new TaskRepository({
      Task: {
        findOne: async (query) => {
          calls.push(["findOne", query]);
          return { taskId: "t_1" };
        },
        findAll: async (query) => {
          calls.push(["findAll", query]);
          return [{ taskId: "t_1" }];
        },
        update: async (values, opts) => {
          calls.push(["update", values, opts]);
          return [1, [{ taskId: "t_1", ...values }]];
        },
        destroy: async (opts) => {
          calls.push(["destroy", opts]);
          return 1;
        },
      },
    });

    assert.equal((await repo.findByTaskId("t_1")).taskId, "t_1");
    await repo.findByProject("proj_1");
    await repo.findByProject("proj_1", { status: "done" });
    assert.equal((await repo.updateByTaskId("t_1", { title: "Updated" })).title, "Updated");
    assert.equal(await repo.deleteByTaskId("t_1"), 1);

    assert.deepEqual(calls[0][1].where, { taskId: "t_1" });
    assert.deepEqual(calls[1][1].where, { projectId: "proj_1" });
    assert.deepEqual(calls[2][1].where, { projectId: "proj_1", status: "done" });
    assert.equal(calls[3][2].returning, true);
    assert.deepEqual(calls[4][1].where, { taskId: "t_1" });
  });

  it("TaskAssignmentRepository findAssignment, assignUser, unassignUser, listAssignees", async () => {
    const calls = [];
    const userModel = { name: "User" };
    const repo = new TaskAssignmentRepository({
      TaskAssignment: {
        findOne: async (query) => {
          calls.push(["findOne", query]);
          return { taskId: "t_1", userId: "u_1" };
        },
        create: async (data) => {
          calls.push(["create", data]);
          return data;
        },
        destroy: async (opts) => {
          calls.push(["destroy", opts]);
          return 1;
        },
        findAll: async (query) => {
          calls.push(["findAll", query]);
          return [{ taskId: "t_1", user: { userId: "u_1" } }];
        },
      },
      User: userModel,
    });

    await repo.findAssignment("t_1", "u_1");
    await repo.assignUser("t_1", "u_1");
    assert.equal(await repo.unassignUser("t_1", "u_1"), 1);
    const assignees = await repo.listAssignees("t_1");

    assert.equal(assignees.length, 1);
    assert.deepEqual(calls[0][1].where, { taskId: "t_1", userId: "u_1" });
    assert.deepEqual(calls[1][1], { taskId: "t_1", userId: "u_1" });
    assert.deepEqual(calls[2][1].where, { taskId: "t_1", userId: "u_1" });
    assert.deepEqual(calls[3][1].include, [
      {
        model: userModel,
        as: "user",
        attributes: ["userId", "firstName", "lastName", "email"],
      },
    ]);
  });
});
