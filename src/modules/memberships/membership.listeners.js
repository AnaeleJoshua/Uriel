const MEMBERSHIP_EVENTS = require("./membership.events");
const defaultLogger = require("../../config/logger");
const { QUEUES } = require("../../infrastructure/queue/QueueManager");

function registerMembershipListeners({
  eventBus,
  cache,
  logger = defaultLogger,
  queueManager,
  getQueueManager,
  io,
  getIo,
}) {
  if (!eventBus) return;

  const resolveQueueManager = () =>
    queueManager || (typeof getQueueManager === "function" ? getQueueManager() : null);
  const resolveIo = () => io || (typeof getIo === "function" ? getIo() : null);

  for (const event of Object.values(MEMBERSHIP_EVENTS)) {
    eventBus.on(event, async ({ orgId, userId } = {}) => {
      if (cache) {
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
      }

      const activeIo = resolveIo();
      if (activeIo) {
        if (orgId) {
          activeIo.of("/org").to(`org:${orgId}`).emit(event, { orgId, userId });
        }
        if (userId) {
          activeIo.to(`user:${userId}`).emit(event, { orgId, userId });
        }
      }

      const qm = resolveQueueManager();
      if (qm?.isEnabled()) {
        await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
          actorId: userId ?? null,
          orgId: orgId ?? null,
          action: event,
          resourceType: "membership",
          resourceId: userId ?? null,
        });
      }
    });
  }
}

module.exports = { registerMembershipListeners };
