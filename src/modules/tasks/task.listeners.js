const TASK_EVENTS = require("./task.events");
const defaultLogger = require("../../config/logger");
const { QUEUES } = require("../../infrastructure/queue/QueueManager");

function registerTaskListeners({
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

  for (const event of Object.values(TASK_EVENTS)) {
    eventBus.on(event, async (payload) => {
      const taskId = payload?.taskId || payload?.task?.taskId;
      const projectId = payload?.projectId || payload?.task?.projectId;
      const userId = payload?.userId;

      if (cache) {
        try {
          if (taskId) await cache.del(`task:${taskId}`);
          if (projectId) await cache.del(`project:${projectId}:tasks`);
          if (userId) await cache.del(`user:${userId}:tasks`);
        } catch (err) {
          logger.warn(
            {
              taskId,
              projectId,
              userId,
              err: { name: err.name, message: err.message },
            },
            "Failed to invalidate task cache",
          );
        }
      }

      const activeIo = resolveIo();
      if (activeIo) {
        if (projectId) {
          activeIo
            .of("/project")
            .to(`project:${projectId}`)
            .emit(event, { taskId, projectId, userId });
        }
        if (event === TASK_EVENTS.ASSIGNED && userId) {
          activeIo
            .to(`user:${userId}`)
            .emit(event, { taskId, projectId, userId });
        }
      }

      const qm = resolveQueueManager();
      if (qm?.isEnabled()) {
        await qm.enqueue(QUEUES.AUDIT, "record-audit-log", {
          actorId: userId ?? payload?.createdBy ?? null,
          action: event,
          resourceType: "task",
          resourceId: taskId ?? null,
          changes: payload?.changes ?? null,
        });
      }
    });
  }
}

module.exports = { registerTaskListeners };
