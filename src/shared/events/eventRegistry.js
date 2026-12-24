const logger = require("../../config/logger");

let registered = false;

/**
 * Registers all module domain event listeners once at application boot.
 * Module listeners will be wired here as modules migrate to `src/modules/`.
 */
function registerAllListeners(registrars = []) {
  if (registered) {
    return;
  }

  for (const register of registrars) {
    if (typeof register === "function") {
      register();
    }
  }

  registered = true;
  logger.info({ listenerGroups: registrars.length }, "Domain event listeners registered");
}

function resetRegistry() {
  registered = false;
}

module.exports = {
  registerAllListeners,
  resetRegistry,
};
