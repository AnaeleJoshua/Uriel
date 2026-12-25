const { ORG_ROLES } = require("../../shared/constants/roles");
const withTransaction = require("../../shared/utils/withTransaction");
const ProjectEvents = require("./project.events");

class ProjectService {
  constructor({ projectRepo, projectMemberRepo, sequelize, eventBus }) {
    this.projectRepo = projectRepo;
    this.projectMemberRepo = projectMemberRepo;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async createProject(data) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      const created = await this.projectRepo.create(data, { transaction });
      await this.projectMemberRepo.create(
        {
          projectId: created.projectId,
          userId: data.ownerId,
          role: ORG_ROLES.OWNER,
        },
        { transaction },
      );
      return created;
    });

    if (this.eventBus) {
      this.eventBus.emit(ProjectEvents.PROJECT_CREATED, project);
    }

    return project;
  }

  async updateProject(projectId, data) {
    const project = await withTransaction(this.sequelize, (transaction) =>
      this.projectRepo.update(projectId, data, { transaction }),
    );

    if (this.eventBus) {
      this.eventBus.emit(ProjectEvents.PROJECT_UPDATED, {
        projectId,
        changes: data,
        project,
      });
    }

    return project;
  }

  async archiveProject(projectId) {
    const project = await withTransaction(this.sequelize, (transaction) =>
      this.projectRepo.archive(projectId, { transaction }),
    );

    if (this.eventBus) {
      this.eventBus.emit(ProjectEvents.PROJECT_ARCHIVED, project);
    }

    return project;
  }

  async unArchiveProject(projectId) {
    const project = await withTransaction(this.sequelize, (transaction) =>
      this.projectRepo.unArchive(projectId, { transaction }),
    );

    if (this.eventBus) {
      this.eventBus.emit(ProjectEvents.PROJECT_UNARCHIVED, project);
    }

    return project;
  }

  async deleteProject(projectId) {
    await withTransaction(this.sequelize, (transaction) =>
      this.projectRepo.delete(projectId, { transaction }),
    );

    if (this.eventBus) {
      this.eventBus.emit(ProjectEvents.PROJECT_DELETED, projectId);
    }

    return true;
  }

  async getAllProjects() {
    return this.projectRepo.findAll({ isArchived: false });
  }

  async getAllArchivedProjects() {
    return this.projectRepo.findAll({ isArchived: true });
  }

  async getProjectById(projectId) {
    return this.projectRepo.findById(projectId);
  }
}

module.exports = ProjectService;
