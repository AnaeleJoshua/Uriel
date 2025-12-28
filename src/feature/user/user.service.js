const UserRepo = require("./user.repo");
const dbInitialization = require("../../models/modelInit");
const eventBus = require("../../event/eventBus");
const UserEvents = require("../../event/user/events");

class UserService {
  constructor({ userRepo, organizationRepo }, sequelize) {
    this.UserRepo = userRepo;
    this.OrganizationRepo = organizationRepo;
    this.sequelize = sequelize;
  }

  //user-related service methods
  async getUserById(userId) {
    const transaction = await this.sequelize.transaction();

    try {
      const user = await this.UserRepo.findById(userId, { transaction });
      if (!user) {
        await transaction.rollback();
        throw new Error("User not found");
      }
      const userOrganisations = await this.OrganizationRepo.findAll(
        {
          include: {
            model: this.UserRepo.User,
            where: { id: userId },
            attributes: ['orgId','orgName','description'],
          },
        },
        { transaction },
      );
      if (userOrganisations.length === 0) {
        await transaction.rollback();
        throw new Error("User does not belong to any organisation");
      }
      await transaction.commit();
      return { user, organisations: userOrganisations };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }
  async updateUser(userId, data) {
    const transaction = await this.sequelize.transaction();
    const {firstName, lastName, phone} = data;
    try {
        //check if user exists
        const existingUser = await this.UserRepo.findById(userId, { transaction });
        if (!existingUser) {
            await transaction.rollback();
            throw new Error("User not found");
        }
      const user = await this.UserRepo.update(userId, data, { transaction });
      await transaction.commit(); 
        eventBus.emit(UserEvents.USER_UPDATED, {    
            userId,
            changes: data,
            user,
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
  const organizationRepo = await OrganizationRepo();
  return new UserService({ userRepo, organizationRepo }, sequelize);
};
