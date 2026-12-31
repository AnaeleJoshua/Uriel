const { AppError, NotFoundError } = require("../../shared/errors");
const withTransaction = require("../../shared/utils/withTransaction");
const USER_EVENTS = require("./user.events");

const ALLOWED_UPDATE_FIELDS = ["firstName", "lastName", "phone"];
const USER_CACHE_TTL_SECONDS = 300;

class UserService {
  constructor({
    userRepository,
    organisationRepository,
    sequelize,
    eventBus,
    cache,
    storageProvider,
    cloudinaryProvider,
  }) {
    this.userRepository = userRepository;
    this.organisationRepository = organisationRepository;
    this.sequelize = sequelize;
    this.eventBus = eventBus;
    this.cache = cache;
    this.storageProvider = storageProvider || cloudinaryProvider;
  }

  async _readThroughCache(key, fetcher, ttlSeconds = USER_CACHE_TTL_SECONDS) {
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

  async getProfile(userId) {
    return this._readThroughCache(`user:${userId}`, async () => {
      const user = await this.userRepository.findProfileById(userId);
      if (!user) {
        throw new NotFoundError("User not found");
      }

      const organisations = this.organisationRepository
        ? await this.organisationRepository.findAllForUser(userId)
        : [];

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
    });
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
    let previousImage = null;

    try {
      previousImage = await withTransaction(this.sequelize, async (transaction) => {
        const existingUser = await this.userRepository.findById(userId, {
          transaction,
        });

        if (!existingUser) {
          throw new NotFoundError("User not found");
        }

        const oldImage = existingUser.displayImage;
        existingUser.displayImage = fileUrl;
        await existingUser.save({ transaction });
        return oldImage;
      });
    } catch (err) {
      if (file.filename && this.storageProvider?.destroy) {
        await this.storageProvider.destroy(file.filename).catch(() => {});
      }
      throw err;
    }

    // Clean up old avatar after DB commit so a failed commit never loses the previous image
    if (previousImage && this.storageProvider?.destroy) {
      const publicId = previousImage.split("/").slice(-1)[0].split(".")[0];
      if (publicId) {
        await this.storageProvider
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
  }

  async getAvatar(userId) {
    return this._readThroughCache(`user:${userId}:avatar`, async () => {
      const user = await this.userRepository.findOne(
        { userId },
        { attributes: ["displayImage"] },
      );

      if (!user || !user.displayImage) {
        throw new NotFoundError("Avatar not found");
      }

      return user.displayImage;
    });
  }
}

module.exports = UserService;
