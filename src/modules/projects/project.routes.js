const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const { ORG_MANAGEMENT } = require("../../shared/constants/roles");
const {
  createProjectSchema,
  updateProjectSchema,
  organisationParamsSchema,
  projectParamsSchema,
} = require("./project.validation");

function createProjectRoutes(
  projectController,
  { isAuthenticated = defaultIsAuthenticated, authorize } = {},
) {
  const router = express.Router();
  const requireOrgMember = authorize ? [authorize.requireOrgMember] : [];
  const requireOrgManagement = authorize ? [authorize(ORG_MANAGEMENT)] : [];

  router.post("/:organisationId", [
    isAuthenticated.check,
    validate(organisationParamsSchema, "params", 400),
    ...requireOrgMember,
    validate(createProjectSchema, "body", 400),
    projectController.createProject,
  ]);
  router.put("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    ...requireOrgMember,
    validate(updateProjectSchema, "body", 400),
    projectController.updateProject,
  ]);
  router.patch("/:organisationId/:projectId/archive", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    ...requireOrgManagement,
    projectController.archiveProject,
  ]);
  router.patch("/:organisationId/:projectId/unarchive", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    ...requireOrgManagement,
    projectController.unArchiveProject,
  ]);
  router.delete("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    ...requireOrgManagement,
    projectController.deleteProject,
  ]);
  router.get("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    ...requireOrgMember,
    projectController.getProjectById,
  ]);
  router.get("/", [isAuthenticated.check, projectController.getAllProjects]);

  return router;
}

module.exports = createProjectRoutes;
