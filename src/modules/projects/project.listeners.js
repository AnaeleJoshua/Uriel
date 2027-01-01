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
          if (projectId) await cache.del(`project:${projectId}`);
          if (organisationId) await cache.del(`org:${organisationId}:projects`);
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
        if (organisationId) {
          activeIo
            .of("/org")
            .to(`org:${organisationId}`)
            .emit(event, { projectId, organisationId });
        }
        if (projectId) {
          activeIo
            .of("/project")
            .to(`project:${projectId}`)
            .emit(event, { projectId, organisationId });
        }
      }

      const qm = resolveQueueManager();
      if (qm?.isEnabled()) {
        await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
          orgId: organisationId ?? null,
          action: event,
          resourceType: "project",
          resourceId: projectId ?? null,
          changes: payload?.changes ?? null,
        });
      }
    });
  }
}

module.exports = { registerProjectListeners };
