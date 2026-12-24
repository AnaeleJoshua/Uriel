const { AppError, NotFoundError } = require("../../shared/errors");
const USER_EVENTS = require("./user.events");

const ALLOWED_UPDATE_FIELDS = ["firstName", "lastName", "phone"];

class UserService {
  constructor({ userRepository, sequelize, eventBus, cloudinaryProvider }) {
    this.userRepository = userRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.cloudinaryProvider = cloudinaryProvider;
  }

  async getProfile(userId) {
    const user = await this.userRepository.findProfileById(userId);
    if (!user) {
      throw new NotFoundError("User not found");
    }

    const organisations = await this.userRepository.findUserOrganisations(userId);

    return {
      userId: user.userId,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      displayImage: user.displayImage,
      isVerified: user.isVerified,
      organisations,
    };
  }

  async updateProfile(userId, payload) {
    const updates = {};
    for (const field of ALLOWED_UPDATE_FIELDS) {
      if (payload[field] !== undefined) {
        updates[field] = payload[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError("No permitted profile fields provided for update", 400);
    }

    const updatedRows = await this.userRepository.updateProfile(userId, updates);
    if (!updatedRows) {
      throw new NotFoundError("User not found");
    }

    if (this.eventBus) {
      this.eventBus.emit(USER_EVENTS.PROFILE_UPDATED, { userId, updates });
    }

    return true;
  }

  async uploadAvatar(userId, file) {
    if (!file) {
      throw new AppError("No file uploaded", 400);
    }

    const fileUrl = file.path;
    const transaction = await this.sequelize.transaction();

    try {
      const existingUser = await this.userRepository.findById(userId, {
        transaction,
      });

      if (!existingUser) {
        await transaction.rollback();
        if (file.filename) {
          await this.cloudinaryProvider.destroy(file.filename).catch(() => {});
        }
        throw new NotFoundError("User not found");
      }

      const previousImage = existingUser.displayImage;

      existingUser.displayImage = fileUrl;
      await existingUser.save({ transaction });
      await transaction.commit();

      // Clean up old avatar after DB commit so a failed commit never loses the previous image
      if (previousImage) {
        const publicId = previousImage.split("/").slice(-1)[0].split(".")[0];
        if (publicId) {
          await this.cloudinaryProvider
            .destroy(`user_${userId}/avatars/${publicId}`)
            .catch(() => {});
        }
      }

      if (this.eventBus) {
        this.eventBus.emit(USER_EVENTS.AVATAR_UPDATED, {
          userId,
          avatarUrl: fileUrl,
        });
      }

      return fileUrl;
    } catch (err) {
      if (!transaction.finished) {
        await transaction.rollback().catch(() => {});
      }
      if (err instanceof AppError) {
        throw err;
      }
      if (file.filename) {
        await this.cloudinaryProvider.destroy(file.filename).catch(() => {});
      }
      throw err;
    }
  }

  async getAvatar(userId) {
    const user = await this.userRepository.findOne(
      { userId },
      { attributes: ["displayImage"] },
    );

    if (!user || !user.displayImage) {
      throw new NotFoundError("Avatar not found");
    }

    return user.displayImage;
  }
}

module.exports = UserService;
