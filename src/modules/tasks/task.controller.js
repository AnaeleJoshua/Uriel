const asyncHandler = require("../../shared/utils/asyncHandler");

class TaskController {
  constructor(taskService) {
    this.taskService = taskService;

    this.createTask = asyncHandler(this.createTask.bind(this));
    this.getTaskById = asyncHandler(this.getTaskById.bind(this));
    this.listProjectTasks = asyncHandler(this.listProjectTasks.bind(this));
    this.updateTask = asyncHandler(this.updateTask.bind(this));
    this.updateTaskStatus = asyncHandler(this.updateTaskStatus.bind(this));
    this.assignTask = asyncHandler(this.assignTask.bind(this));
    this.unassignTask = asyncHandler(this.unassignTask.bind(this));
    this.listTaskAssignees = asyncHandler(this.listTaskAssignees.bind(this));
    this.deleteTask = asyncHandler(this.deleteTask.bind(this));
  }

  async createTask(req, res) {
    const task = await this.taskService.createTask(
      req.params.projectId,
      req.user.userId,
      req.body,
    );
    return res.status(201).json({
      status: "success",
      message: "Task created successfully",
      data: task,
    });
  }

  async getTaskById(req, res) {
    const task = await this.taskService.getTaskById(
      req.params.taskId,
      req.user.userId,
    );
    return res.status(200).json({ status: "success", data: task });
  }

  async listProjectTasks(req, res) {
    const tasks = await this.taskService.listProjectTasks(
      req.params.projectId,
      req.query,
      req.user.userId,
    );
    return res.status(200).json({ status: "success", data: tasks });
  }

  async updateTask(req, res) {
    const task = await this.taskService.updateTask(
      req.params.taskId,
      req.body,
      req.user.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "Task updated successfully",
      data: task,
    });
  }

  async updateTaskStatus(req, res) {
    const task = await this.taskService.updateTaskStatus(
      req.params.taskId,
      req.body.status,
      req.user.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "Task status updated successfully",
      data: task,
    });
  }

  async assignTask(req, res) {
    const assignment = await this.taskService.assignTask(
      req.params.taskId,
      req.body.userId,
      req.user.userId,
    );
    return res.status(201).json({
      status: "success",
      message: "User assigned to task successfully",
      data: assignment,
    });
  }

  async unassignTask(req, res) {
    await this.taskService.unassignTask(
      req.params.taskId,
      req.body.userId,
      req.user.userId,
    );
    return res.status(200).json({
      status: "success",
      message: "User unassigned from task successfully",
    });
  }

  async listTaskAssignees(req, res) {
    const assignees = await this.taskService.listTaskAssignees(
      req.params.taskId,
      req.user.userId,
    );
    return res.status(200).json({ status: "success", data: assignees });
  }

  async deleteTask(req, res) {
    await this.taskService.deleteTask(req.params.taskId, req.user.userId);
    return res.status(204).send();
  }
}

module.exports = TaskController;
