const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const {
  createProjectSchema,
  updateProjectSchema,
  organisationParamsSchema,
  projectParamsSchema,
} = require("./project.validation");

function createProjectRoutes(
  projectController,
  { isAuthenticated = defaultIsAuthenticated } = {},
) {
  const router = express.Router();

  router.post("/:organisationId", [
    isAuthenticated.check,
    validate(organisationParamsSchema, "params", 400),
    validate(createProjectSchema, "body", 400),
    projectController.createProject,
  ]);
  router.put("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    validate(updateProjectSchema, "body", 400),
    projectController.updateProject,
  ]);
  router.patch("/:organisationId/:projectId/archive", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    projectController.archiveProject,
  ]);
  router.patch("/:organisationId/:projectId/unarchive", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    projectController.unArchiveProject,
  ]);
  router.delete("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    projectController.deleteProject,
  ]);
  router.get("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    projectController.getProjectById,
  ]);
  router.get("/", [isAuthenticated.check, projectController.getAllProjects]);

  return router;
}

module.exports = createProjectRoutes;
