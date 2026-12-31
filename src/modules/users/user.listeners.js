const USER_EVENTS = require("./user.events");
const defaultLogger = require("../../config/logger");

function registerUserListeners({ eventBus, cache, logger = defaultLogger }) {
  if (!eventBus) return;

  const invalidateUserCache = async ({ userId }) => {
    if (!cache || !userId) return;
    try {
      await cache.del(`user:${userId}`);
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "Failed to invalidate user cache",
      );
    }
  };

  const invalidateAvatarCache = async ({ userId }) => {
    if (!cache || !userId) return;
    try {
      await cache.del(`user:${userId}`);
      await cache.del(`user:${userId}:avatar`);
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "Failed to invalidate user avatar cache",
      );
    }
  };

  eventBus.on(USER_EVENTS.PROFILE_UPDATED, invalidateUserCache);
  eventBus.on(USER_EVENTS.AVATAR_UPDATED, invalidateAvatarCache);
}

module.exports = { registerUserListeners };
