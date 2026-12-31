const PROJECT_EVENTS = require("./project.events");
const defaultLogger = require("../../config/logger");

function registerProjectListeners({
  eventBus,
  cache,
  logger = defaultLogger,
}) {
  if (!eventBus) return;

  const invalidateProjectCache = async (payload) => {
    if (!cache) return;
    const projectId =
      typeof payload === "string"
        ? payload
        : payload?.projectId || payload?.project?.projectId;
    const organisationId =
      payload?.organisationId || payload?.project?.organisationId;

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
  };

  for (const event of Object.values(PROJECT_EVENTS)) {
    eventBus.on(event, invalidateProjectCache);
  }
}

module.exports = { registerProjectListeners };
