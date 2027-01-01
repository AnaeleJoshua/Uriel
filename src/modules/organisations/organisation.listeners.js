const ORGANISATION_EVENTS = require("./organisation.events");
const defaultLogger = require("../../config/logger");
const { QUEUES } = require("../../infrastructure/queue/QueueManager");

function registerOrganisationListeners({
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

  for (const event of Object.values(ORGANISATION_EVENTS)) {
    eventBus.on(event, async ({ orgId, ownerId } = {}) => {
      if (cache) {
        try {
          if (orgId) await cache.del(`org:${orgId}`);
          if (ownerId) {
            await cache.del(`user:${ownerId}:organisations`);
            await cache.del(`user:${ownerId}`);
          }
        } catch (err) {
          logger.warn(
            { orgId, ownerId, err: { name: err.name, message: err.message } },
            "Failed to invalidate organisation cache",
          );
        }
      }

      const activeIo = resolveIo();
      if (activeIo && ownerId) {
        activeIo.to(`user:${ownerId}`).emit(event, { orgId, ownerId });
      }

      const qm = resolveQueueManager();
      if (qm?.isEnabled()) {
        await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
          actorId: ownerId ?? null,
          orgId: orgId ?? null,
          action: event,
          resourceType: "organisation",
          resourceId: orgId ?? null,
        });
      }
    });
  }
}

module.exports = { registerOrganisationListeners };
