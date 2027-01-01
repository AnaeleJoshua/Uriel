const { AppError, NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const PROJECT_EVENTS = require("./project.events");

class ProjectMemberService {
  constructor({
    projectRepository,
    projectMemberRepository,
    membershipRepository,
    userRepository,
    sequelize,
    eventBus,
  }) {
    this.projectRepository = projectRepository;
    this.projectMemberRepository = projectMemberRepository;
    this.membershipRepository = membershipRepository;
    this.userRepository = userRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async _ensureProjectInOrg(projectId, organisationId, transaction) {
    const project = await this.projectRepository.findById(projectId, {
      attributes: ["projectId", "organisationId"],
      transaction,
    });
    if (
      !project ||
      (organisationId &&
        project.organisationId &&
        project.organisationId !== organisationId)
    ) {
      throw new NotFoundError("Project not found");
    }
    return project;
  }

  async listMembers(organisationId, projectId) {
    await this._ensureProjectInOrg(projectId, organisationId);
    return this.projectMemberRepository.listActiveMembers(projectId);
  }

  async addMember(organisationId, projectId, { userId, role = "member" }) {
    const member = await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectInOrg(projectId, organisationId, transaction);

      if (this.userRepository) {
        const user = await this.userRepository.findOne(
          { userId },
          { attributes: ["userId"], transaction },
        );
        if (!user) {
          throw new NotFoundError("User not found");
        }
      }

      if (this.membershipRepository) {
        const orgMembership = await this.membershipRepository.findMembership(
          userId,
          organisationId,
          { transaction },
        );
        if (!orgMembership) {
          throw new AppError(
            "User must be a member of the parent organisation before joining this project",
            400,
          );
        }
      }

      const existing = await this.projectMemberRepository.findMembership(
        projectId,
        userId,
        { transaction },
      );

      if (existing?.isActive) {
        throw new AppError("User is already a member of this project", 409);
      }

      if (existing && !existing.isActive) {
        return this.projectMemberRepository.update(
          existing.id,
          {
            role,
            isActive: true,
            removedAt: null,
            removedBy: null,
          },
          { transaction },
        );
      }

      return this.projectMemberRepository.create(
        { projectId, userId, role, isActive: true },
        { transaction },
      );
    });

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.MEMBER_ADDED, {
        projectId,
        organisationId,
        userId,
        role,
      });
    }

    return member;
  }

  async updateMemberRole(organisationId, projectId, targetUserId, role) {
    const updated = await withTransaction(
      this.sequelize,
      async (transaction) => {
        await this._ensureProjectInOrg(projectId, organisationId, transaction);

        const member = await this.projectMemberRepository.findActiveMembership(
          projectId,
          targetUserId,
          { transaction },
        );
        if (!member) {
          throw new NotFoundError("Project member not found");
        }

        if (member.role === "owner" && role !== "owner") {
          const ownerCount = await this.projectMemberRepository.countActiveOwners(
            projectId,
            { transaction },
          );
          if (ownerCount <= 1) {
            throw new AppError(
              "Cannot demote the last active project owner",
              400,
            );
          }
        }

        return this.projectMemberRepository.update(
          member.id,
          { role },
          { transaction },
        );
      },
    );

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.MEMBER_ROLE_UPDATED, {
        projectId,
        organisationId,
        userId: targetUserId,
        role,
      });
    }

    return updated;
  }

  async removeMember(organisationId, projectId, targetUserId, removedById) {
    await withTransaction(this.sequelize, async (transaction) => {
      await this._ensureProjectInOrg(projectId, organisationId, transaction);

      const member = await this.projectMemberRepository.findActiveMembership(
        projectId,
        targetUserId,
        { transaction },
      );
      if (!member) {
        throw new NotFoundError("Project member not found");
      }

      if (member.role === "owner") {
        const ownerCount = await this.projectMemberRepository.countActiveOwners(
          projectId,
          { transaction },
        );
        if (ownerCount <= 1) {
          throw new AppError(
            "Cannot remove the last active project owner",
            400,
          );
        }
      }

      await this.projectMemberRepository.softDelete(member.id, removedById, {
        transaction,
      });
    });

    if (this.eventBus) {
      this.eventBus.emit(PROJECT_EVENTS.MEMBER_REMOVED, {
        projectId,
        organisationId,
        userId: targetUserId,
        removedBy: removedById,
      });
    }

    return true;
  }
}

module.exports = ProjectMemberService;
