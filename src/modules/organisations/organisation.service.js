const { ORG_ROLES } = require("../../shared/constants/roles");
const { NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const ORGANISATION_EVENTS = require("./organisation.events");

class OrganisationService {
  constructor({
    organisationRepository,
    membershipRepository,
    userRepository,
    sequelize,
    eventBus,
  }) {
    this.organisationRepository = organisationRepository;
    this.membershipRepository = membershipRepository;
    this.userRepository = userRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
  }

  async getOrganisationById(orgId) {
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
  }

  async getAllOrganisations(userId) {
    const userOrganisations =
      await this.organisationRepository.findAllForUser(userId);

    return userOrganisations.map((org) => ({
      orgId: org.orgId,
      orgName: org.orgName,
      description: org.description,
      createdBy: org.createdBy,
    }));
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
}

module.exports = OrganisationService;
