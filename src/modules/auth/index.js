const AuthService = require("./auth.service");
const AuthTokenService = require("./token.service");
const EmailConfirmationService = require("./emailConfirmation.service");
const PasswordResetService = require("./passwordReset.service");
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
  queueManager,
  getQueueManager,
  io,
  getIo,
}) {
  const authTokenService = new AuthTokenService({
    userRepository,
    redisClient,
    logger,
    isProduction,
    getRefreshSecret,
    tokenService,
  });
  const emailConfirmationService = new EmailConfirmationService({
    userRepository,
    tokenService,
  });
  const passwordResetService = new PasswordResetService({
    userRepository,
    eventBus,
    tokenService,
    passwordHasher,
  });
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
    authTokenService,
    emailConfirmationService,
    passwordResetService,
  });
  const controller = new AuthController(service, {
    tokenService: authTokenService,
    emailConfirmationService,
    passwordResetService,
    isProduction,
    getAppBaseUrl,
  });
  const router = createAuthRoutes(controller, { isAuthenticated });

  return {
    router,
    service,
    tokenService: authTokenService,
    emailConfirmationService,
    passwordResetService,
    controller,
    registerListeners: () =>
      registerAuthListeners({
        eventBus,
        emailProvider,
        logger,
        tokenService,
        queueManager,
        getQueueManager,
        io,
        getIo,
      }),
  };
}

module.exports = createAuthModule;
