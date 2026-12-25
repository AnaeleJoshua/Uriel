const { Op } = require("sequelize");
const BaseRepository = require("../../shared/repository/BaseRepository");

const PROFILE_ATTRIBUTES = [
  "userId",
  "firstName",
  "lastName",
  "email",
  "phone",
  "displayImage",
  "isVerified",
];

class UserRepository extends BaseRepository {
  constructor(models) {
    super(models.User);
    this.models = models;
  }

  async findByEmail(email, options = {}) {
    return this.findOne({ email }, options);
  }

  async findProfileById(userId, options = {}) {
    return this.findOne(
      { userId },
      {
        attributes: PROFILE_ATTRIBUTES,
        ...options,
      },
    );
  }

  async findUserOrganisations(userId, options = {}) {
    return this.models.Organisation.findAll({
      attributes: ["orgId", "orgName", "description"],
      include: {
        model: this.model,
        where: { userId },
        attributes: [],
      },
      ...options,
    });
  }

  async updateProfile(userId, updates, options = {}) {
    const [updatedRows] = await this.model.update(updates, {
      where: { userId },
      ...options,
    });
    return updatedRows;
  }

  async updateAvatar(userId, displayImage, options = {}) {
    const [updatedRows] = await this.model.update(
      { displayImage },
      { where: { userId }, ...options },
    );
    return updatedRows;
  }

  async findByResetToken(resetPasswordCode, options = {}) {
    return this.findOne({ resetPasswordCode }, options);
  }

  async findByValidResetToken(resetPasswordCode, now = new Date(), options = {}) {
    return this.findOne(
      {
        resetPasswordCode,
        resetPasswordExpires: { [Op.gt]: now },
      },
      options,
    );
  }

  async findByConfirmationToken(confirmationCode, options = {}) {
    return this.findOne({ confirmationCode }, options);
  }

  async findByValidConfirmationToken(
    confirmationCode,
    now = new Date(),
    options = {},
  ) {
    return this.findOne(
      {
        confirmationCode,
        confirmationExpires: { [Op.gt]: now },
      },
      options,
    );
  }
}

module.exports = UserRepository;
