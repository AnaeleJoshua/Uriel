const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const { ORG_MANAGEMENT } = require("../../shared/constants/roles");
const {
  createProjectSchema,
  updateProjectSchema,
  organisationParamsSchema,
  projectParamsSchema,
  projectMemberParamsSchema,
  addProjectMemberSchema,
  updateProjectMemberRoleSchema,
} = require("./project.validation");

function createProjectRoutes(
  projectController,
  {
    isAuthenticated = defaultIsAuthenticated,
    authorize,
    projectAccess,
    projectMemberController,
  } = {},
) {
  const router = express.Router();
  const requireOrgMember = authorize ? [authorize.requireOrgMember] : [];
  const requireOrgManagement = authorize ? [authorize(ORG_MANAGEMENT)] : [];
  const requireProjectMember = projectAccess
    ? [projectAccess.member]
    : requireOrgMember;
  const requireProjectManager = projectAccess
    ? [projectAccess.manager]
    : requireOrgManagement;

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
    ...requireProjectMember,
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

  if (projectMemberController) {
    router.get("/:organisationId/:projectId/members", [
      isAuthenticated.check,
      validate(projectParamsSchema, "params", 400),
      ...requireProjectMember,
      projectMemberController.listMembers,
    ]);
    router.post("/:organisationId/:projectId/members", [
      isAuthenticated.check,
      validate(projectParamsSchema, "params", 400),
      ...requireProjectManager,
      validate(addProjectMemberSchema, "body", 400),
      projectMemberController.addMember,
    ]);
    router.patch("/:organisationId/:projectId/members/:userId", [
      isAuthenticated.check,
      validate(projectMemberParamsSchema, "params", 400),
      ...requireProjectManager,
      validate(updateProjectMemberRoleSchema, "body", 400),
      projectMemberController.updateMemberRole,
    ]);
    router.delete("/:organisationId/:projectId/members/:userId", [
      isAuthenticated.check,
      validate(projectMemberParamsSchema, "params", 400),
      ...requireProjectManager,
      projectMemberController.removeMember,
    ]);
  }

  router.get("/:organisationId/:projectId", [
    isAuthenticated.check,
    validate(projectParamsSchema, "params", 400),
    ...requireProjectMember,
    projectController.getProjectById,
  ]);
  router.get("/", [isAuthenticated.check, projectController.getAllProjects]);

  return router;
}

module.exports = createProjectRoutes;
