const AuthService = require("./auth.service");
const AuthController = require("./auth.controller");
const createAuthRoutes = require("./auth.routes");
const { registerAuthListeners } = require("./auth.listeners");

function createAuthModule({
  userRepository,
  models,
  sequelize,
  eventBus,
  redisClient,
  emailProvider,
}) {
  const service = new AuthService({
    userRepository,
    models,
    sequelize,
    eventBus,
    redisClient,
  });
  const controller = new AuthController(service);
  const router = createAuthRoutes(controller);

  return {
    router,
    service,
    controller,
    registerListeners: () =>
      registerAuthListeners({ eventBus, emailProvider }),
  };
}

module.exports = createAuthModule;
