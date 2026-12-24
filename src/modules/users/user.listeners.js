const USER_EVENTS = require("./user.events");
const logger = require("../../config/logger");

function registerUserListeners({ eventBus, cache }) {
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

  eventBus.on(USER_EVENTS.PROFILE_UPDATED, invalidateUserCache);
  eventBus.on(USER_EVENTS.AVATAR_UPDATED, invalidateUserCache);
}

module.exports = { registerUserListeners };
