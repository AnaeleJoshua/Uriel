const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const {
  createTaskSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
  assignTaskSchema,
  taskQuerySchema,
  taskParamsSchema,
  projectTaskParamsSchema,
} = require("./task.validation");

function createTaskRoutes(
  taskController,
  { isAuthenticated = defaultIsAuthenticated } = {},
) {
  const router = express.Router();

  router.post("/project/:projectId", [
    isAuthenticated.check,
    validate(projectTaskParamsSchema, "params", 400),
    validate(createTaskSchema, "body", 400),
    taskController.createTask,
  ]);
  router.get("/project/:projectId", [
    isAuthenticated.check,
    validate(projectTaskParamsSchema, "params", 400),
    validate(taskQuerySchema, "query", 400),
    taskController.listProjectTasks,
  ]);
  router.get("/:taskId", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    taskController.getTaskById,
  ]);
  router.patch("/:taskId", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    validate(updateTaskSchema, "body", 400),
    taskController.updateTask,
  ]);
  router.patch("/:taskId/status", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    validate(updateTaskStatusSchema, "body", 400),
    taskController.updateTaskStatus,
  ]);
  router.delete("/:taskId", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    taskController.deleteTask,
  ]);
  router.get("/:taskId/assignees", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    taskController.listTaskAssignees,
  ]);
  router.post("/:taskId/assign", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    validate(assignTaskSchema, "body", 400),
    taskController.assignTask,
  ]);
  router.delete("/:taskId/assign", [
    isAuthenticated.check,
    validate(taskParamsSchema, "params", 400),
    validate(assignTaskSchema, "body", 400),
    taskController.unassignTask,
  ]);

  return router;
}

module.exports = createTaskRoutes;
