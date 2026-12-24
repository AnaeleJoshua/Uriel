const dbInitialization = require("../../models/modelInit");

class UserRepo {
  constructor(models) {
    this.User = models.User;
  }
  async createUser(data, options = {}) {
    return this.User.create(data, options);
  }

  async findById(userId, options = {}) {
    return this.User.findOne({
      where: { userId },
      ...options,
    });
  }

  async findAll(where = {}, options = {}) {
    return this.User.findAll({
      where,
      ...options,
    });
  }

  async update(userId, data, options = {}) {
    const [_, [user]] = await this.User.update(data, {
      where: { userId },
      returning: true, // Postgres
      ...options,
    });

    return user;
  }

  async delete(userId, options = {}) {
    return this.User.destroy({
      where: { userId },
      ...options,
    });
  }
}

module.exports = async () => {
  const { models } = await dbInitialization;
  return new UserRepo(models);
};
