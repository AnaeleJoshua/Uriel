const AuthService = require("./auth.service");
const AuthController = require("./auth.controller");
const createAuthRoutes = require("./auth.routes");
const { registerAuthListeners } = require("./auth.listeners");

function createAuthModule({
  userRepository,
  organisationRepository,
  membershipRepository,
  sequelize,
  eventBus,
  redisClient,
  emailProvider,
  logger,
  isAuthenticated,
  isProduction,
  getRefreshSecret,
  getAppBaseUrl,
  tokenService,
  passwordHasher,
  idGenerator,
}) {
  const service = new AuthService({
    userRepository,
    organisationRepository,
    membershipRepository,
    sequelize,
    eventBus,
    redisClient,
    emailProvider,
    logger,
    isProduction,
    getRefreshSecret,
    tokenService,
    passwordHasher,
    idGenerator,
  });
  const controller = new AuthController(service, {
    isProduction,
    getAppBaseUrl,
  });
  const router = createAuthRoutes(controller, { isAuthenticated });

  return {
    router,
    service,
    controller,
    registerListeners: () =>
      registerAuthListeners({ eventBus, emailProvider, logger, tokenService }),
  };
}

module.exports = createAuthModule;
