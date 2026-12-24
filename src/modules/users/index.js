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
  cloudinaryProvider,
}) {
  const repository = new UserRepository(models);
  const service = new UserService({
    userRepository: repository,
    sequelize,
    eventBus,
    cloudinaryProvider,
  });
  const controller = new UserController(service);
  const router = createUserRoutes(controller);

  return {
    router,
    service,
    controller,
    repository,
    registerListeners: () => registerUserListeners({ eventBus, cache }),
  };
}

module.exports = createUserModule;
