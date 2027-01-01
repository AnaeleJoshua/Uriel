const OrganisationRepository = require("./organisation.repository");
const OrganisationService = require("./organisation.service");
const OrganisationController = require("./organisation.controller");
const createOrganisationRoutes = require("./organisation.routes");
const { registerOrganisationListeners } = require("./organisation.listeners");

function createOrganisationModule({
  models,
  sequelize,
  eventBus,
  cache,
  logger,
  isAuthenticated,
  organisationRepository,
  membershipRepository,
  userRepository,
  membershipRouter,
  authorize,
  queueManager,
  getQueueManager,
  io,
  getIo,
}) {
  const repository = organisationRepository || new OrganisationRepository(models);
  const service = new OrganisationService({
    organisationRepository: repository,
    membershipRepository,
    userRepository,
    sequelize,
    eventBus,
    cache,
  });
  const controller = new OrganisationController(service);
  const router = createOrganisationRoutes(
    controller,
    membershipRouter,
    authorize,
    { isAuthenticated },
  );

  return {
    router,
    service,
    controller,
    repository,
    registerListeners: () =>
      registerOrganisationListeners({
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

module.exports = createOrganisationModule;
