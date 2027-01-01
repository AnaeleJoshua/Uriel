const ProjectRepository = require("./project.repository");
const ProjectMemberRepository = require("./projectMember.repository");
const ProjectService = require("./project.service");
const ProjectController = require("./project.controller");
const createProjectRoutes = require("./project.routes");
const { registerProjectListeners } = require("./project.listeners");

function createProjectModule({
  models,
  sequelize,
  eventBus,
  cache,
  logger,
  isAuthenticated,
  authorize,
  organisationRepository,
  projectRepository,
  projectMemberRepository,
  queueManager,
  getQueueManager,
  io,
  getIo,
}) {
  const repository = projectRepository || new ProjectRepository(models);
  const memberRepository =
    projectMemberRepository || new ProjectMemberRepository(models);
  const service = new ProjectService({
    projectRepository: repository,
    projectMemberRepository: memberRepository,
    organisationRepository,
    sequelize,
    eventBus,
    cache,
  });
  const controller = new ProjectController(service, { logger });
  const router = createProjectRoutes(controller, {
    isAuthenticated,
    authorize,
  });

  return {
    router,
    service,
    controller,
    repository,
    memberRepository,
    registerListeners: () =>
      registerProjectListeners({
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

module.exports = createProjectModule;
