const USER_EVENTS = require("./user.events");
const defaultLogger = require("../../config/logger");
const { QUEUES } = require("../../infrastructure/queue/QueueManager");

function registerUserListeners({
  eventBus,
  cache,
  logger = defaultLogger,
  queueManager,
  getQueueManager,
}) {
  if (!eventBus) return;

  const resolveQueueManager = () =>
    queueManager || (typeof getQueueManager === "function" ? getQueueManager() : null);

  const enqueueAudit = async (action, userId, changes = null) => {
    const qm = resolveQueueManager();
    if (!qm?.isEnabled()) return;
    await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
      actorId: userId ?? null,
      action,
      resourceType: "user",
      resourceId: userId ?? null,
      changes,
    });
  };

  const invalidateUserCache = async ({ userId, updates }) => {
    if (cache && userId) {
      try {
        await cache.del(`user:${userId}`);
      } catch (err) {
        logger.warn(
          { userId, err: { name: err.name, message: err.message } },
          "Failed to invalidate user cache",
        );
      }
    }
    await enqueueAudit(USER_EVENTS.PROFILE_UPDATED, userId, updates || null);
  };

  const invalidateAvatarCache = async ({ userId, avatarUrl }) => {
    if (cache && userId) {
      try {
        await cache.del(`user:${userId}`);
        await cache.del(`user:${userId}:avatar`);
      } catch (err) {
        logger.warn(
          { userId, err: { name: err.name, message: err.message } },
          "Failed to invalidate user avatar cache",
        );
      }
    }
    await enqueueAudit(
      USER_EVENTS.AVATAR_UPDATED,
      userId,
      avatarUrl ? { avatarUrl } : null,
    );
  };

  eventBus.on(USER_EVENTS.PROFILE_UPDATED, invalidateUserCache);
  eventBus.on(USER_EVENTS.AVATAR_UPDATED, invalidateAvatarCache);
}

module.exports = { registerUserListeners };
