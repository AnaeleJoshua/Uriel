const dbInitialization = require("../models/modelInit");
const logger = require("../config/logger");
const { ORG_ROLES } = require("../shared/constants/roles");

module.exports = {
  // Get organization by ID (membership enforced via route middleware)
  getOrganisationById: async (req, res) => {
    const { models } = await dbInitialization;
    const { Organisation } = models;

    try {
      const { orgId } = req.params;
      const organisation = await Organisation.findOne({
        where: { orgId },
        attributes: ["orgId", "orgName", "description", "ownerId", "createdBy", "createdAt", "updatedAt"],
      });

      if (!organisation) {
        return res.status(404).json({
          status: "error",
          message: "Organization not found",
        });
      }

      return res.status(200).json({
        status: "success",
        data: organisation.toJSON(),
      });
    } catch (error) {
      logger.error(
        { err: { name: error.name, message: error.message }, orgId: req.params?.orgId },
        "Error fetching organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to retrieve the organization",
      });
    }
  },

  // Get all organizations associated with the authenticated user
  getAllOrganisation: async (req, res) => {
    const userId = req.user.userId;
    const { models } = await dbInitialization;
    const { Organisation, User } = models;

    try {
      const userOrganisations = await Organisation.findAll({
        attributes: ["orgId", "orgName", "description", "createdBy"],
        include: [{ model: User, where: { userId }, attributes: [] }],
      });

      return res.status(200).json({
        status: "success",
        data: userOrganisations.map((org) => ({
          orgId: org.orgId,
          orgName: org.orgName,
          description: org.description,
          createdBy: org.createdBy,
        })),
      });
    } catch (error) {
      logger.error(
        { err: { name: error.name, message: error.message }, userId },
        "Error fetching organizations",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to retrieve organizations",
      });
    }
  },

  // Create a new organization
  newOrganisation: async (req, res) => {
    const { models, sequelize } = await dbInitialization;
    const { Organisation, UserOrganisation, User } = models;
    const { orgName, description } = req.body;
    const userId = req.user.userId;
    const transaction = await sequelize.transaction();

    try {
      const user = await User.findOne({ where: { userId }, transaction });

      if (!user) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found",
        });
      }

      const newOrg = await Organisation.create(
        {
          orgName,
          description,
          createdBy: `${user.firstName} ${user.lastName}`,
          ownerId: userId,
        },
        { transaction },
      );

      await UserOrganisation.create(
        { userId, orgId: newOrg.orgId, role: ORG_ROLES.OWNER },
        { transaction },
      );

      await transaction.commit();
      return res.status(201).json({
        status: "success",
        message: "Organization created successfully",
        data: {
          orgId: newOrg.orgId,
          orgName: newOrg.orgName,
          description: newOrg.description,
          createdBy: newOrg.createdBy,
        },
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, userId },
        "Error creating organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to create the organization",
      });
    }
  },

  // Add a user to an organization
  addUserToOrganisation: async (req, res) => {
    const { orgId } = req.params;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        status: "error",
        message: "User ID is required",
      });
    }

    const { models, sequelize } = await dbInitialization;
    const { Organisation, UserOrganisation, User } = models;
    const transaction = await sequelize.transaction();

    try {
      const organisation = await Organisation.findOne({
        where: { orgId },
        transaction,
      });

      if (!organisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "Organization not found",
        });
      }

      const targetUser = await User.findOne({
        where: { userId },
        attributes: ["userId"],
        transaction,
      });

      if (!targetUser) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found",
        });
      }

      const existingMembership = await UserOrganisation.findOne({
        where: { userId, orgId },
        transaction,
      });

      if (existingMembership) {
        await transaction.rollback();
        return res.status(409).json({
          status: "error",
          message: "User is already a member of this organization",
        });
      }

      await UserOrganisation.create(
        { userId, orgId, role: ORG_ROLES.USER },
        { transaction },
      );
      await transaction.commit();

      return res.status(201).json({
        status: "success",
        message: "User successfully added to the organization",
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, orgId },
        "Error adding user to organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to add the user to the organization",
      });
    }
  },

  // Admin/owner removes another user from an organization
  removeUserFromOrganisation: async (req, res) => {
    const { orgId } = req.params;
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        status: "error",
        message: "User ID is required",
      });
    }

    const { models, sequelize } = await dbInitialization;
    const { Organisation, UserOrganisation } = models;
    const transaction = await sequelize.transaction();

    try {
      const membership = await UserOrganisation.findOne({
        where: { userId, orgId },
        transaction,
      });
      if (!membership) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found in the organization",
        });
      }

      const organisation = await Organisation.findOne({
        where: { orgId },
        transaction,
      });
      if (!organisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "Organization not found",
        });
      }

      if (membership.userId === organisation.ownerId || membership.role === ORG_ROLES.OWNER) {
        await transaction.rollback();
        return res.status(400).json({
          status: "error",
          message: "Owner cannot be removed from the organization",
        });
      }

      await UserOrganisation.destroy({ where: { userId, orgId }, transaction });
      await transaction.commit();

      return res.status(200).json({
        status: "success",
        message: "User removed successfully",
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, orgId },
        "Error removing user from organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to remove the user from the organization",
      });
    }
  },

  // Self-service leave: always derives the leaving member from req.user.userId
  leaveOrganisation: async (req, res) => {
    const { orgId } = req.params;
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        status: "error",
        message: "Authentication required",
      });
    }

    const { models, sequelize } = await dbInitialization;
    const { Organisation, UserOrganisation } = models;
    const transaction = await sequelize.transaction();

    try {
      const membership = await UserOrganisation.findOne({
        where: { userId, orgId },
        transaction,
      });
      if (!membership) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "You are not a member of this organization",
        });
      }

      const organisation = await Organisation.findOne({
        where: { orgId },
        transaction,
      });
      if (!organisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "Organization not found",
        });
      }

      if (membership.userId === organisation.ownerId || membership.role === ORG_ROLES.OWNER) {
        await transaction.rollback();
        return res.status(400).json({
          status: "error",
          message: "Organization owner cannot leave without transferring ownership",
        });
      }

      await UserOrganisation.destroy({ where: { userId, orgId }, transaction });
      await transaction.commit();

      return res.status(200).json({
        status: "success",
        message: "Successfully left the organization",
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, orgId, userId },
        "Error leaving organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to leave the organization",
      });
    }
  },

  // Get all users in an organisation
  getAllOrganisationUsers: async (req, res) => {
    const { orgId } = req.params;
    const { models, sequelize } = await dbInitialization;
    const { User, Organisation } = models;
    const transaction = await sequelize.transaction();

    try {
      const organisationUsers = await User.findAll({
        attributes: ["userId", "firstName", "lastName", "email"],
        include: [
          {
            model: Organisation,
            as: "organisations",
            where: { orgId },
            attributes: [],
          },
        ],
        transaction,
      });

      await transaction.commit();

      if (!organisationUsers.length) {
        return res.status(404).json({
          status: "error",
          message: "No users found for this organisation",
        });
      }

      return res.status(200).json({
        status: "success",
        data: organisationUsers.map((user) => ({
          userId: user.userId,
          name: `${user.firstName} ${user.lastName}`,
          email: user.email,
        })),
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, orgId },
        "Error fetching users for organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to retrieve users for the organization",
      });
    }
  },

  // Promote a member to admin in an organisation
  assignAdmin: async (req, res) => {
    const { userId } = req.body;
    const { orgId } = req.params;

    if (!userId) {
      return res.status(400).json({
        status: "error",
        message: "User ID is required",
      });
    }

    const { models, sequelize } = await dbInitialization;
    const { Organisation, UserOrganisation } = models;
    const transaction = await sequelize.transaction();

    try {
      const organisation = await Organisation.findOne({
        where: { orgId },
        transaction,
      });

      if (!organisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "Organization not found",
        });
      }

      const userOrganisation = await UserOrganisation.findOne({
        where: { userId, orgId },
        transaction,
      });

      if (!userOrganisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found in the organization",
        });
      }

      if (userOrganisation.role === ORG_ROLES.OWNER) {
        await transaction.rollback();
        return res.status(400).json({
          status: "error",
          message: "Owner role cannot be changed to admin",
        });
      }

      if (userOrganisation.role === ORG_ROLES.ADMIN) {
        await transaction.rollback();
        return res.status(400).json({
          status: "error",
          message: "User is already an admin of the organization",
        });
      }

      await UserOrganisation.update(
        { role: ORG_ROLES.ADMIN },
        { where: { userId, orgId }, transaction },
      );

      await transaction.commit();
      return res.status(200).json({
        status: "success",
        message: "User successfully assigned as admin to the organization",
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, orgId },
        "Error assigning admin to organization",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to assign the user as admin to the organization",
      });
    }
  },

  // Demote an admin to regular user in an organisation
  removeAdmin: async (req, res) => {
    const { userId } = req.body;
    const { orgId } = req.params;

    if (!userId) {
      return res.status(400).json({
        status: "error",
        message: "User ID is required",
      });
    }

    const { models, sequelize } = await dbInitialization;
    const { Organisation, UserOrganisation } = models;
    const transaction = await sequelize.transaction();

    try {
      const organisation = await Organisation.findOne({
        where: { orgId },
        transaction,
      });

      if (!organisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "Organization not found",
        });
      }

      const userOrganisation = await UserOrganisation.findOne({
        where: { userId, orgId },
        transaction,
      });

      if (!userOrganisation) {
        await transaction.rollback();
        return res.status(404).json({
          status: "error",
          message: "User not found in the organization",
        });
      }

      if (userOrganisation.role !== ORG_ROLES.ADMIN) {
        await transaction.rollback();
        return res.status(400).json({
          status: "error",
          message: "User is not an admin of the organization",
        });
      }

      await UserOrganisation.update(
        { role: ORG_ROLES.USER },
        { where: { userId, orgId }, transaction },
      );

      await transaction.commit();
      return res.status(200).json({
        status: "success",
        message: "Admin role removed successfully",
      });
    } catch (error) {
      await transaction.rollback();
      logger.error(
        { err: { name: error.name, message: error.message }, orgId },
        "Error removing admin role",
      );
      return res.status(500).json({
        status: "error",
        message: "Failed to remove admin role from user",
      });
    }
  },
};
