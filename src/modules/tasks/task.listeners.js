const TASK_EVENTS = require("./task.events");
const defaultLogger = require("../../config/logger");

function registerTaskListeners({ eventBus, cache, logger = defaultLogger }) {
  if (!eventBus) return;

  const invalidateTaskCache = async (payload) => {
    if (!cache) return;
    const taskId = payload?.taskId || payload?.task?.taskId;
    const projectId = payload?.projectId || payload?.task?.projectId;
    const userId = payload?.userId;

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
  };

  for (const event of Object.values(TASK_EVENTS)) {
    eventBus.on(event, invalidateTaskCache);
  }
}

module.exports = { registerTaskListeners };
