const MEMBERSHIP_EVENTS = require("./membership.events");
const defaultLogger = require("../../config/logger");

function registerMembershipListeners({
  eventBus,
  cache,
  logger = defaultLogger,
}) {
  if (!eventBus) return;

  const invalidateMembershipCache = async ({ orgId, userId }) => {
    if (!cache) return;
    try {
      if (orgId) await cache.del(`org:${orgId}:members`);
      if (userId) {
        await cache.del(`user:${userId}:permissions`);
        await cache.del(`user:${userId}:organisations`);
        await cache.del(`user:${userId}`);
      }
    } catch (err) {
      logger.warn(
        { orgId, userId, err: { name: err.name, message: err.message } },
        "Failed to invalidate membership cache",
      );
    }
  };

  for (const event of Object.values(MEMBERSHIP_EVENTS)) {
    eventBus.on(event, invalidateMembershipCache);
  }
}

module.exports = { registerMembershipListeners };
