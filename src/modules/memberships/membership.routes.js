const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const { ORG_ROLES, ORG_MANAGEMENT } = require("../../shared/constants/roles");
const {
  memberUserIdSchema,
  membershipParamsSchema,
} = require("./membership.validation");

function createMembershipRoutes(
  membershipController,
  authorize,
  { isAuthenticated = defaultIsAuthenticated } = {},
) {
  const router = express.Router();

  router.get("/:orgId/allUsers", [
    isAuthenticated.check,
    validate(membershipParamsSchema, "params", 400),
    authorize(ORG_MANAGEMENT),
    membershipController.getAllOrganisationUsers,
  ]);

  router.post("/:orgId/addUser", [
    isAuthenticated.check,
    validate(membershipParamsSchema, "params", 400),
    authorize(ORG_MANAGEMENT),
    validate(memberUserIdSchema, "body", 400),
    membershipController.addUserToOrganisation,
  ]);

  router.patch("/:orgId/assign-Admin", [
    isAuthenticated.check,
    validate(membershipParamsSchema, "params", 400),
    authorize([ORG_ROLES.OWNER]),
    validate(memberUserIdSchema, "body", 400),
    membershipController.assignAdmin,
  ]);

  router.patch("/:orgId/removeAdmin", [
    isAuthenticated.check,
    validate(membershipParamsSchema, "params", 400),
    authorize([ORG_ROLES.OWNER]),
    validate(memberUserIdSchema, "body", 400),
    membershipController.removeAdmin,
  ]);

  router.delete("/:orgId/remove-user", [
    isAuthenticated.check,
    validate(membershipParamsSchema, "params", 400),
    authorize(ORG_MANAGEMENT),
    validate(memberUserIdSchema, "body", 400),
    membershipController.removeUserFromOrganisation,
  ]);

  // Dedicated self-leave handler: derives member ID from req.user.userId only
  router.post("/:orgId/leave", [
    isAuthenticated.check,
    validate(membershipParamsSchema, "params", 400),
    authorize.requireOrgMember,
    membershipController.leaveOrganisation,
  ]);

  return router;
}

module.exports = createMembershipRoutes;
