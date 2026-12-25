const { ORG_ROLES } = require("../../shared/constants/roles");
const {
  AppError,
  NotFoundError,
  UnauthorizedError,
} = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const MEMBERSHIP_EVENTS = require("./membership.events");

class MembershipService {
  constructor({
    membershipRepository,
    organisationRepository,
    userRepository,
    sequelize,
    eventBus,
  }) {
    this.membershipRepository = membershipRepository;
    this.organisationRepository = organisationRepository;
    this.userRepository = userRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async getOrganisationUsers(orgId) {
    const users = await this.membershipRepository.listOrganisationUsers(orgId);
    if (!users.length) {
      throw new NotFoundError("No users found for this organisation");
    }

    return users.map((user) => ({
      userId: user.userId,
      name: `${user.firstName} ${user.lastName}`,
      email: user.email,
    }));
  }

  async addUser(orgId, userId) {
    if (!userId) {
      throw new AppError("User ID is required", 400);
    }

    await withTransaction(this.sequelize, async (transaction) => {
      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        transaction,
      });
      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      const targetUser = await this.userRepository.findOne(
        { userId },
        { attributes: ["userId"], transaction },
      );
      if (!targetUser) {
        throw new NotFoundError("User not found");
      }

      const existingMembership = await this.membershipRepository.findMembership(
        userId,
        orgId,
        { transaction },
      );
      if (existingMembership) {
        throw new AppError(
          "User is already a member of this organization",
          409,
        );
      }

      await this.membershipRepository.addMember(
        { userId, orgId, role: ORG_ROLES.USER },
        { transaction },
      );
    });

    if (this.eventBus) {
      this.eventBus.emit(MEMBERSHIP_EVENTS.USER_ADDED, { orgId, userId });
    }
  }

  async removeUser(orgId, userId) {
    if (!userId) {
      throw new AppError("User ID is required", 400);
    }

    await withTransaction(this.sequelize, async (transaction) => {
      const membership = await this.membershipRepository.findMembership(
        userId,
        orgId,
        { transaction },
      );
      if (!membership) {
        throw new NotFoundError("User not found in the organization");
      }

      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        transaction,
      });
      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      if (
        membership.userId === organisation.ownerId ||
        membership.role === ORG_ROLES.OWNER
      ) {
        throw new AppError("Owner cannot be removed from the organization", 400);
      }

      await this.membershipRepository.removeMember(userId, orgId, {
        transaction,
      });
    });

    if (this.eventBus) {
      this.eventBus.emit(MEMBERSHIP_EVENTS.USER_REMOVED, { orgId, userId });
    }
  }

  async leaveOrganisation(orgId, userId) {
    if (!userId) {
      throw new UnauthorizedError("Authentication required");
    }

    await withTransaction(this.sequelize, async (transaction) => {
      const membership = await this.membershipRepository.findMembership(
        userId,
        orgId,
        { transaction },
      );
      if (!membership) {
        throw new NotFoundError("You are not a member of this organization");
      }

      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        transaction,
      });
      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      if (
        membership.userId === organisation.ownerId ||
        membership.role === ORG_ROLES.OWNER
      ) {
        throw new AppError(
          "Organization owner cannot leave without transferring ownership",
          400,
        );
      }

      await this.membershipRepository.removeMember(userId, orgId, {
        transaction,
      });
    });

    if (this.eventBus) {
      this.eventBus.emit(MEMBERSHIP_EVENTS.USER_LEFT, { orgId, userId });
    }
  }

  async assignAdmin(orgId, userId) {
    if (!userId) {
      throw new AppError("User ID is required", 400);
    }

    await withTransaction(this.sequelize, async (transaction) => {
      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        transaction,
      });
      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      const membership = await this.membershipRepository.findMembership(
        userId,
        orgId,
        { transaction },
      );
      if (!membership) {
        throw new NotFoundError("User not found in the organization");
      }

      if (membership.role === ORG_ROLES.OWNER) {
        throw new AppError("Owner role cannot be changed to admin", 400);
      }

      if (membership.role === ORG_ROLES.ADMIN) {
        throw new AppError(
          "User is already an admin of the organization",
          400,
        );
      }

      await this.membershipRepository.updateRole(
        userId,
        orgId,
        ORG_ROLES.ADMIN,
        { transaction },
      );
    });

    if (this.eventBus) {
      this.eventBus.emit(MEMBERSHIP_EVENTS.ADMIN_ASSIGNED, { orgId, userId });
    }
  }

  async removeAdmin(orgId, userId) {
    if (!userId) {
      throw new AppError("User ID is required", 400);
    }

    await withTransaction(this.sequelize, async (transaction) => {
      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        transaction,
      });
      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      const membership = await this.membershipRepository.findMembership(
        userId,
        orgId,
        { transaction },
      );
      if (!membership) {
        throw new NotFoundError("User not found in the organization");
      }

      if (membership.role !== ORG_ROLES.ADMIN) {
        throw new AppError("User is not an admin of the organization", 400);
      }

      await this.membershipRepository.updateRole(userId, orgId, ORG_ROLES.USER, {
        transaction,
      });
    });

    if (this.eventBus) {
      this.eventBus.emit(MEMBERSHIP_EVENTS.ADMIN_REMOVED, { orgId, userId });
    }
  }
}

module.exports = MembershipService;
