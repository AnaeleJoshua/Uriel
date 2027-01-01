const { ORG_ROLES, ORG_MANAGEMENT } = require("../../shared/constants/roles");
const { NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const PROJECT_EVENTS = require("./project.events");

const PROJECT_CACHE_TTL_SECONDS = 300;

class ProjectService {
  constructor({
    projectRepository,
    projectMemberRepository,
    organisationRepository,
    membershipRepository,
    sequelize,
    eventBus,
    cache,
  }) {
    this.projectRepository = projectRepository;
    this.projectMemberRepository = projectMemberRepository;
    this.organisationRepository = organisationRepository;
    this.membershipRepository = membershipRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.cache = cache;
  }

  async _readThroughCache(
    key,
    fetcher,
    ttlSeconds = PROJECT_CACHE_TTL_SECONDS,
  ) {
    if (!this.cache) {
      return fetcher();
    }
    if (typeof this.cache.getOrSet === "function") {
      return this.cache.getOrSet(key, fetcher, ttlSeconds);
    }
    const cached = await this.cache.get(key);
    if (cached !== null) {
      return cached;
    }
    const value = await fetcher();
    if (value !== null && value !== undefined) {
      await this.cache.set(key, value, ttlSeconds);
    }
    return value;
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

  async _ensureProjectBelongsToOrg(projectId, organisationId, transaction) {
    if (!organisationId || typeof this.projectRepository.findById !== "function") {
      return;
    }
    const existing = await this.projectRepository.findById(projectId, {
      attributes: ["projectId", "organisationId"],
      transaction,
    });
    if (!existing) {
      throw new NotFoundError("Project not found");
    }
    if (existing.organisationId && existing.organisationId !== organisationId) {
      throw new NotFoundError("Project not found");
    }
  }

  async updateProject(projectId, data, organisationId) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectBelongsToOrg(
        projectId,
        organisationId,
        transaction,
      );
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

  async archiveProject(projectId, organisationId) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectBelongsToOrg(
        projectId,
        organisationId,
        transaction,
      );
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

  async unArchiveProject(projectId, organisationId) {
    const project = await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectBelongsToOrg(
        projectId,
        organisationId,
        transaction,
      );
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

  async deleteProject(projectId, organisationId) {
    await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectBelongsToOrg(
        projectId,
        organisationId,
        transaction,
      );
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

  async getAllProjects(userId) {
    if (userId && this.organisationRepository) {
      const organisations =
        await this.organisationRepository.findAllForUser(userId);
      const orgIds = [...new Set(organisations.map((org) => org.orgId))];
      if (orgIds.length === 0) {
        return [];
      }

      let allowedProjectIds = null;
      const getAllowedProjectIds = async () => {
        if (allowedProjectIds !== null) return allowedProjectIds;
        if (
          this.projectMemberRepository &&
          typeof this.projectMemberRepository.listProjectIdsForUser === "function"
        ) {
          const ids =
            await this.projectMemberRepository.listProjectIdsForUser(userId);
          allowedProjectIds = new Set(ids);
        } else {
          allowedProjectIds = new Set();
        }
        return allowedProjectIds;
      };

      const grouped = await Promise.all(
        orgIds.map(async (organisationId) => {
          const projects = await this._readThroughCache(
            `org:${organisationId}:projects`,
            () =>
              this.projectRepository.findActiveByOrganisation(organisationId),
          );

          if (!this.membershipRepository) {
            return projects;
          }

          const membership = await this.membershipRepository.findMembership(
            userId,
            organisationId,
          );
          if (!membership) {
            return [];
          }
          if (ORG_MANAGEMENT.includes(membership.role)) {
            return projects;
          }

          const allowed = await getAllowedProjectIds();
          return projects.filter((project) => allowed.has(project.projectId));
        }),
      );
      return grouped.flat();
    }

    return this._readThroughCache("projects:active", () =>
      this.projectRepository.findAll({ isArchived: false }),
    );
  }

  async getAllArchivedProjects() {
    return this._readThroughCache("projects:archived", () =>
      this.projectRepository.findAll({ isArchived: true }),
    );
  }

  async getProjectById(projectId, organisationId) {
    const project = await this._readThroughCache(
      `project:${projectId}`,
      async () => {
        const found = await this.projectRepository.findById(projectId);
        if (!found) {
          throw new NotFoundError("Project not found");
        }
        return found;
      },
    );

    if (
      organisationId &&
      project.organisationId &&
      project.organisationId !== organisationId
    ) {
      throw new NotFoundError("Project not found");
    }

    return project;
  }
}

module.exports = ProjectService;
