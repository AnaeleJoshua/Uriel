const UserRepo = require("./user.repo");
const OrganisationRepo = require("../organisation/organisation.repo");
const dbInitialization = require("../../models/modelInit");
const eventBus = require("../../event/eventBus");
const UserEvents = require("../../event/user/events");

const ALLOWED_UPDATE_FIELDS = ["firstName", "lastName", "phone"];

class UserService {
  constructor({ userRepo, organizationRepo }, sequelize) {
    this.UserRepo = userRepo;
    this.OrganizationRepo = organizationRepo;
    this.sequelize = sequelize;
  }

  async getUserById(userId) {
    const transaction = await this.sequelize.transaction();

    try {
      const user = await this.UserRepo.findById(userId, { transaction });
      if (!user) {
        await transaction.rollback();
        const err = new Error("User not found");
        err.statusCode = 404;
        throw err;
      }
      const userOrganisations = await this.OrganizationRepo.findAll(
        {},
        {
          include: {
            model: this.UserRepo.User,
            where: { userId },
            attributes: [],
          },
          attributes: ["orgId", "orgName", "description"],
          transaction,
        },
      );
      await transaction.commit();
      return { user, organisations: userOrganisations };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async updateUser(userId, data) {
    const updates = {};
    for (const field of ALLOWED_UPDATE_FIELDS) {
      if (data[field] !== undefined) {
        updates[field] = data[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      const err = new Error("No permitted profile fields provided");
      err.statusCode = 400;
      throw err;
    }

    const transaction = await this.sequelize.transaction();
    try {
      const existingUser = await this.UserRepo.findById(userId, { transaction });
      if (!existingUser) {
        await transaction.rollback();
        const err = new Error("User not found");
        err.statusCode = 404;
        throw err;
      }
      const user = await this.UserRepo.update(userId, updates, { transaction });
      await transaction.commit();
      eventBus.emit(UserEvents.USER_UPDATED, {
        userId,
        changes: updates,
      });
      return user;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
}

module.exports = async () => {
  const { sequelize } = await dbInitialization;
  const userRepo = await UserRepo();
  const organizationRepo = await OrganisationRepo();
  return new UserService({ userRepo, organizationRepo }, sequelize);
};
