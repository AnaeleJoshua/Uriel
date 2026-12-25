const ProjectRepo = require("./project.repo");
const ProjectMemberRepo = require("./projectMembers.repo");
const ProjectService = require("./project.service");
const ProjectController = require("./project.controller");
const createProjectRoutes = require("./project.routes");

function createProjectModule({
  models,
  sequelize,
  eventBus,
  logger,
  isAuthenticated,
  projectRepo,
  projectMemberRepo,
}) {
  const repo = projectRepo || new ProjectRepo(models);
  const memberRepo = projectMemberRepo || new ProjectMemberRepo(models);
  const service = new ProjectService({
    projectRepo: repo,
    projectMemberRepo: memberRepo,
    sequelize,
    eventBus,
  });
  const controller = new ProjectController(service, { logger });
  const router = createProjectRoutes(controller, { isAuthenticated });

  return {
    router,
    service,
    controller,
    projectRepo: repo,
    projectMemberRepo: memberRepo,
  };
}

module.exports = createProjectModule;
