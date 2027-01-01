const PROJECT_EVENTS = require("./project.events");
const defaultLogger = require("../../config/logger");
const { QUEUES } = require("../../infrastructure/queue/QueueManager");

function registerProjectListeners({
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

  for (const event of Object.values(PROJECT_EVENTS)) {
    eventBus.on(event, async (payload) => {
      const projectId =
        typeof payload === "string"
          ? payload
          : payload?.projectId || payload?.project?.projectId;
      const organisationId =
        payload?.organisationId || payload?.project?.organisationId;

      if (cache) {
        try {
          if (projectId) {
            await cache.del(`project:${projectId}`);
            await cache.del(`project:${projectId}:members`);
          }
          if (organisationId) await cache.del(`org:${organisationId}:projects`);
          if (payload?.userId) await cache.del(`user:${payload.userId}:projects`);
          await cache.del("projects:active");
          await cache.del("projects:archived");
        } catch (err) {
          logger.warn(
            {
              projectId,
              organisationId,
              err: { name: err.name, message: err.message },
            },
            "Failed to invalidate project cache",
          );
        }
      }

      const activeIo = resolveIo();
      if (activeIo) {
        const socketPayload = {
          projectId,
          organisationId,
          ...(payload?.userId ? { userId: payload.userId } : {}),
          ...(payload?.role ? { role: payload.role } : {}),
        };
        if (organisationId) {
          activeIo
            .of("/org")
            .to(`org:${organisationId}`)
            .emit(event, socketPayload);
        }
        if (projectId) {
          const projectNs = activeIo.of("/project");
          projectNs.to(`project:${projectId}`).emit(event, socketPayload);

          // Evict removed member sockets from project rooms to keep live access synchronized
          if (
            event === PROJECT_EVENTS.MEMBER_REMOVED &&
            payload?.userId &&
            typeof projectNs.in === "function"
          ) {
            try {
              const room = projectNs.in(`project:${projectId}`);
              if (typeof room.fetchSockets === "function") {
                const sockets = await room.fetchSockets();
                for (const sock of sockets) {
                  if (sock.user?.userId === payload.userId) {
                    sock.leave(`project:${projectId}`);
                    sock.leave(`project:${projectId}:chat`);
                  }
                }
              }
            } catch (err) {
              logger.warn(
                {
                  projectId,
                  userId: payload.userId,
                  err: { name: err.name, message: err.message },
                },
                "Failed to evict removed member from project socket room",
              );
            }
          }
        }
      }

      const qm = resolveQueueManager();
      if (qm?.isEnabled()) {
        await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
          actorId: payload?.removedBy ?? payload?.ownerId ?? null,
          orgId: organisationId ?? null,
          action: event,
          resourceType: "project",
          resourceId: projectId ?? null,
          changes:
            payload?.changes ??
            (payload?.userId
              ? { userId: payload.userId, ...(payload.role ? { role: payload.role } : {}) }
              : null),
        });
      }
    });
  }
}

module.exports = { registerProjectListeners };
