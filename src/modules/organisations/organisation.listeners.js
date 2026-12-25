const ORGANISATION_EVENTS = require("./organisation.events");
const defaultLogger = require("../../config/logger");

function registerOrganisationListeners({
  eventBus,
  cache,
  logger = defaultLogger,
}) {
  if (!eventBus) return;

  const invalidateOrgCache = async ({ orgId }) => {
    if (!cache || !orgId) return;
    try {
      await cache.del(`org:${orgId}`);
    } catch (err) {
      logger.warn(
        { orgId, err: { name: err.name, message: err.message } },
        "Failed to invalidate organisation cache",
      );
    }
  };

  for (const event of Object.values(ORGANISATION_EVENTS)) {
    eventBus.on(event, invalidateOrgCache);
  }
}

module.exports = { registerOrganisationListeners };
