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
    eventBus.on(event, async ({ orgId, ownerId, previousOwnerId } = {}) => {
      if (cache) {
        try {
          if (orgId) {
            await cache.del(`org:${orgId}`);
            await cache.del(`org:${orgId}:members`);
          }
          for (const uid of [ownerId, previousOwnerId].filter(Boolean)) {
            await cache.del(`user:${uid}:organisations`);
            await cache.del(`user:${uid}:permissions`);
            await cache.del(`user:${uid}`);
          }
        } catch (err) {
          logger.warn(
            {
              orgId,
              ownerId,
              previousOwnerId,
              err: { name: err.name, message: err.message },
            },
            "Failed to invalidate organisation cache",
          );
        }
      }

      const activeIo = resolveIo();
      if (activeIo) {
        if (ownerId) {
          activeIo.to(`user:${ownerId}`).emit(event, {
            orgId,
            ownerId,
            ...(previousOwnerId ? { previousOwnerId } : {}),
          });
        }
        if (previousOwnerId && orgId) {
          activeIo.of("/org").to(`org:${orgId}`).emit(event, {
            orgId,
            ownerId,
            previousOwnerId,
          });
        }
      }

      const qm = resolveQueueManager();
      if (qm?.isEnabled()) {
        await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
          actorId: previousOwnerId ?? ownerId ?? null,
          orgId: orgId ?? null,
          action: event,
          resourceType: "organisation",
          resourceId: orgId ?? null,
          ...(previousOwnerId
            ? { changes: { previousOwnerId, newOwnerId: ownerId } }
            : {}),
        });
      }
    });
  }
}

module.exports = { registerOrganisationListeners };
