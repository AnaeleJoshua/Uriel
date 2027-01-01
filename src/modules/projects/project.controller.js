const asyncHandler = require("../../shared/utils/asyncHandler");
const defaultLogger = require("../../config/logger");

class ProjectController {
  constructor(projectService, { logger = defaultLogger } = {}) {
    this.projectService = projectService;
    this.logger = logger;

    this.createProject = asyncHandler(this.createProject.bind(this));
    this.updateProject = asyncHandler(this.updateProject.bind(this));
    this.archiveProject = asyncHandler(this.archiveProject.bind(this));
    this.unArchiveProject = asyncHandler(this.unArchiveProject.bind(this));
    this.deleteProject = asyncHandler(this.deleteProject.bind(this));
    this.getProjectById = asyncHandler(this.getProjectById.bind(this));
    this.getAllProjects = asyncHandler(this.getAllProjects.bind(this));
    this.getAllArchivedProjects = asyncHandler(
      this.getAllArchivedProjects.bind(this),
    );
  }

  async createProject(req, res) {
    const userId = req.user.userId;
    const payload = {
      ...req.body,
      organisationId: req.params.organisationId,
      ownerId: userId,
      createdBy: userId,
      updatedBy: userId,
    };
    const project = await this.projectService.createProject(payload);
    this.logger.info(
      { projectId: project.projectId, userId },
      "Project created",
    );
    return res.status(201).json(project);
  }

  async updateProject(req, res) {
    const userId = req.user?.userId;
    const payload = userId ? { ...req.body, updatedBy: userId } : req.body;
    const project = await this.projectService.updateProject(
      req.params.projectId,
      payload,
      req.params.organisationId,
    );
    return res.status(200).json(project);
  }

  async archiveProject(req, res) {
    const project = await this.projectService.archiveProject(
      req.params.projectId,
      req.params.organisationId,
    );
    return res.status(200).json(project);
  }

  async unArchiveProject(req, res) {
    const project = await this.projectService.unArchiveProject(
      req.params.projectId,
      req.params.organisationId,
    );
    return res.status(200).json(project);
  }

  async deleteProject(req, res) {
    await this.projectService.deleteProject(
      req.params.projectId,
      req.params.organisationId,
    );
    return res.status(204).send();
  }

  async getProjectById(req, res) {
    const project = await this.projectService.getProjectById(
      req.params.projectId,
      req.params.organisationId,
    );
    return res.status(200).json(project);
  }

  async getAllProjects(req, res) {
    const projects = await this.projectService.getAllProjects(req.user?.userId);
    return res.status(200).json(projects);
  }

  async getAllArchivedProjects(req, res) {
    const projects = await this.projectService.getAllArchivedProjects();
    return res.status(200).json(projects);
  }
}

module.exports = ProjectController;
