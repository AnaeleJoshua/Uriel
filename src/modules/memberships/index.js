const MembershipRepository = require("./membership.repository");
const MembershipService = require("./membership.service");
const MembershipController = require("./membership.controller");
const createMembershipRoutes = require("./membership.routes");
const { registerMembershipListeners } = require("./membership.listeners");
const createAuthorize = require("../../shared/middleware/authorize");

function createMembershipModule({
  models,
  sequelize,
  eventBus,
  cache,
  logger,
  isAuthenticated,
  organisationRepository,
  userRepository,
  membershipRepository,
  queueManager,
  getQueueManager,
  io,
  getIo,
}) {
  const repository = membershipRepository || new MembershipRepository(models);
  const authorize = createAuthorize(repository);
  const service = new MembershipService({
    membershipRepository: repository,
    organisationRepository,
    userRepository,
    sequelize,
    eventBus,
    cache,
  });
  const controller = new MembershipController(service);
  const router = createMembershipRoutes(controller, authorize, {
    isAuthenticated,
  });

  return {
    router,
    service,
    controller,
    repository,
    authorize,
    registerListeners: () =>
      registerMembershipListeners({
        eventBus,
        cache,
        logger,
        queueManager,
        getQueueManager,
        io,
        getIo,
      }),
  };
}

module.exports = createMembershipModule;
