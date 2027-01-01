const { ORG_ROLES } = require("../../shared/constants/roles");
const { AppError, ForbiddenError, NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const ORGANISATION_EVENTS = require("./organisation.events");

const ORG_CACHE_TTL_SECONDS = 300;

class OrganisationService {
  constructor({
    organisationRepository,
    membershipRepository,
    userRepository,
    sequelize,
    eventBus,
    cache,
  }) {
    this.organisationRepository = organisationRepository;
    this.membershipRepository = membershipRepository;
    this.userRepository = userRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.cache = cache;
  }

  async _readThroughCache(key, fetcher, ttlSeconds = ORG_CACHE_TTL_SECONDS) {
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

  async getOrganisationById(orgId) {
    return this._readThroughCache(`org:${orgId}`, async () => {
      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        attributes: [
          "orgId",
          "orgName",
          "description",
          "ownerId",
          "createdBy",
          "createdAt",
          "updatedAt",
        ],
      });

      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      return organisation.toJSON ? organisation.toJSON() : organisation;
    });
  }

  async getAllOrganisations(userId) {
    return this._readThroughCache(`user:${userId}:organisations`, async () => {
      const userOrganisations =
        await this.organisationRepository.findAllForUser(userId);

      return userOrganisations.map((org) => ({
        orgId: org.orgId,
        orgName: org.orgName,
        description: org.description,
        createdBy: org.createdBy,
      }));
    });
  }

  async createOrganisation(userId, { orgName, description }) {
    const newOrg = await withTransaction(this.sequelize, async (transaction) => {
      const user = await this.userRepository.findOne(
        { userId },
        { transaction },
      );
      if (!user) {
        throw new NotFoundError("User not found");
      }

      const org = await this.organisationRepository.create(
        {
          orgName,
          description,
          createdBy: `${user.firstName} ${user.lastName}`,
          ownerId: userId,
        },
        { transaction },
      );

      await this.membershipRepository.addMember(
        { userId, orgId: org.orgId, role: ORG_ROLES.OWNER },
        { transaction },
      );

      return org;
    });

    if (this.eventBus) {
      this.eventBus.emit(ORGANISATION_EVENTS.CREATED, {
        orgId: newOrg.orgId,
        ownerId: userId,
      });
    }

    return {
      orgId: newOrg.orgId,
      orgName: newOrg.orgName,
      description: newOrg.description,
      createdBy: newOrg.createdBy,
    };
  }

  async transferOwnership(orgId, currentOwnerId, newOwnerId) {
    if (!newOwnerId) {
      throw new AppError("newOwnerId is required", 400);
    }
    if (String(currentOwnerId) === String(newOwnerId)) {
      throw new AppError("You are already the owner of this organisation", 400);
    }

    const updated = await withTransaction(this.sequelize, async (transaction) => {
      const organisation = await this.organisationRepository.findByOrgId(orgId, {
        transaction,
      });
      if (!organisation) {
        throw new NotFoundError("Organization not found");
      }

      if (String(organisation.ownerId) !== String(currentOwnerId)) {
        throw new ForbiddenError("Only the organisation owner can transfer ownership");
      }

      const targetMembership = await this.membershipRepository.findMembership(
        newOwnerId,
        orgId,
        { transaction },
      );
      if (!targetMembership) {
        throw new NotFoundError("Target user is not a member of this organization");
      }

      await this.membershipRepository.updateRole(
        currentOwnerId,
        orgId,
        ORG_ROLES.ADMIN,
        { transaction },
      );
      await this.membershipRepository.updateRole(
        newOwnerId,
        orgId,
        ORG_ROLES.OWNER,
        { transaction },
      );
      await this.organisationRepository.updateOwner(orgId, newOwnerId, {
        transaction,
      });

      return {
        orgId,
        previousOwnerId: currentOwnerId,
        ownerId: newOwnerId,
      };
    });

    if (this.eventBus) {
      this.eventBus.emit(ORGANISATION_EVENTS.OWNERSHIP_TRANSFERRED, updated);
    }

    return updated;
  }
}

module.exports = OrganisationService;
