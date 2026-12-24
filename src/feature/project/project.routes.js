const router = require("express").Router();
const isAuthenticated = require("../../shared/middlewares/IsAuthenticatedMiddleware");
const ProjectController = require("./project.controller");

module.exports = async () => {
  const controller = await ProjectController();
  router.post(
    "/:organisationId",
    [isAuthenticated.check],
    controller.createProject,
  );
  router.put(
    "/:organisationId/:projectId",
    [isAuthenticated.check],
    controller.updateProject,
  );
  router.patch(
    "/:organisationId/:projectId/archive",
    [isAuthenticated.check],
    controller.archiveProject,
  );
  router.patch(
    "/:organisationId/:projectId/unarchive",
    [isAuthenticated.check],
    controller.unArchiveProject,
  );
  router.delete(
    "/:organisationId/:projectId",
    [isAuthenticated.check],
    controller.deleteProject,
  );
  router.get(
    "/:organisationId/:projectId",
    [isAuthenticated.check],
    controller.getProjectById,
  );
  router.get("/", [isAuthenticated.check], controller.getAllProjects);

  return router;
};
