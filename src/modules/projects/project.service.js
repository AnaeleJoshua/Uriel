const { ORG_ROLES } = require("../../shared/constants/roles");
const { NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const PROJECT_EVENTS = require("./project.events");

class ProjectService {
  constructor({
    projectRepository,
    projectMemberRepository,
    sequelize,
    eventBus,
  }) {
    this.projectRepository = projectRepository;
    this.projectMemberRepository = projectMemberRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async createProject(data) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      const created = await this.projectRepository.create(data, {
        transaction,
      });
      await this.projectMemberRepository.create(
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
      this.eventBus.emit(PROJECT_EVENTS.CREATED, project);
    }

    return project;
  }

  async updateProject(projectId, data) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      const updated = await this.projectRepository.update(projectId, data, {
        transaction,
      });
      if (!updated) {
        throw new NotFoundError("Project not found");
      }
      return updated;
    });

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.UPDATED, {
        projectId,
        organisationId: project.organisationId,
        changes: data,
        project,
      });
    }

    return project;
  }

  async archiveProject(projectId) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      const archived = await this.projectRepository.archive(projectId, {
        transaction,
      });
      if (!archived) {
        throw new NotFoundError("Project not found");
      }
      return archived;
    });

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.ARCHIVED, project);
    }

    return project;
  }

  async unArchiveProject(projectId) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      const unarchived = await this.projectRepository.unArchive(projectId, {
        transaction,
      });
      if (!unarchived) {
        throw new NotFoundError("Project not found");
      }
      return unarchived;
    });

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.UNARCHIVED, project);
    }

    return project;
  }

  async deleteProject(projectId) {
    await withTransaction(this.sequelize, async (transaction) => {
      const deletedCount = await this.projectRepository.delete(projectId, {
        transaction,
      });
      if (!deletedCount) {
        throw new NotFoundError("Project not found");
      }
    });

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.DELETED, { projectId });
    }

    return true;
  }

  async getAllProjects() {
    return this.projectRepository.findAll({ isArchived: false });
  }

  async getAllArchivedProjects() {
    return this.projectRepository.findAll({ isArchived: true });
  }

  async getProjectById(projectId) {
    const project = await this.projectRepository.findById(projectId);
    if (!project) {
      throw new NotFoundError("Project not found");
    }
    return project;
  }
}

module.exports = ProjectService;
