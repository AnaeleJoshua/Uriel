const UserRepository = require("./user.repository");
const UserService = require("./user.service");
const UserController = require("./user.controller");
const createUserRoutes = require("./user.routes");
const { registerUserListeners } = require("./user.listeners");

function createUserModule({
  models,
  sequelize,
  eventBus,
  cache,
  storageProvider,
  cloudinaryProvider,
  logger,
  isAuthenticated,
  upload,
  userRepository,
  organisationRepository,
}) {
  const repository = userRepository || new UserRepository(models);
  const service = new UserService({
    userRepository: repository,
    organisationRepository,
    sequelize,
    eventBus,
    cache,
    storageProvider: storageProvider || cloudinaryProvider,
  });
  const controller = new UserController(service);
  const router = createUserRoutes(controller, { isAuthenticated, upload });

  return {
    router,
    service,
    controller,
    repository,
    registerListeners: () => registerUserListeners({ eventBus, cache, logger }),
  };
}

module.exports = createUserModule;
