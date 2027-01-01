const ProjectRepository = require("./project.repository");
const ProjectMemberRepository = require("./projectMember.repository");
const ProjectService = require("./project.service");
const ProjectController = require("./project.controller");
const ProjectMemberService = require("./projectMember.service");
const ProjectMemberController = require("./projectMember.controller");
const createProjectRoutes = require("./project.routes");
const { registerProjectListeners } = require("./project.listeners");
const {
  createProjectAccessMiddleware,
} = require("../../shared/middleware/projectAccess");

function createProjectModule({
  models,
  sequelize,
  eventBus,
  cache,
  logger,
  isAuthenticated,
  authorize,
  projectAccess,
  organisationRepository,
  membershipRepository,
  userRepository,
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
    membershipRepository,
    sequelize,
    eventBus,
    cache,
  });
  const memberService = new ProjectMemberService({
    projectRepository: repository,
    projectMemberRepository: memberRepository,
    membershipRepository,
    userRepository,
    sequelize,
    eventBus,
  });
  const controller = new ProjectController(service, { logger });
  const memberController = new ProjectMemberController(memberService);
  const activeProjectAccess =
    projectAccess ||
    (membershipRepository
      ? createProjectAccessMiddleware({
          membershipRepository,
          projectMemberRepository: memberRepository,
        })
      : null);
  const router = createProjectRoutes(controller, {
    isAuthenticated,
    authorize,
    projectAccess: activeProjectAccess,
    projectMemberController: memberController,
  });

  return {
    router,
    service,
    memberService,
    controller,
    memberController,
    repository,
    memberRepository,
    projectAccess: activeProjectAccess,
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
