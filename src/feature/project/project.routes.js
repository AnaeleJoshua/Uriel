const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");

function createProjectRoutes(
  controller,
  { isAuthenticated = defaultIsAuthenticated } = {},
) {
  const router = express.Router();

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
}

module.exports = createProjectRoutes;
