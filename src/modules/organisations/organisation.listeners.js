const ORGANISATION_EVENTS = require("./organisation.events");
const defaultLogger = require("../../config/logger");

function registerOrganisationListeners({
  eventBus,
  cache,
  logger = defaultLogger,
}) {
  if (!eventBus) return;

  const invalidateOrgCache = async ({ orgId, ownerId }) => {
    if (!cache) return;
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
  };

  for (const event of Object.values(ORGANISATION_EVENTS)) {
    eventBus.on(event, invalidateOrgCache);
  }
}

module.exports = { registerOrganisationListeners };
