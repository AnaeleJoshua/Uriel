const router = require("express").Router();
const isAuthenticated = require("../shared/middlewares/IsAuthenticatedMiddleware");
const OrganisationController = require("../controllers/organisationsController");
const SchemaValidationMiddleware = require("../shared/middlewares/SchemaValidationMiddleware");
const isAuthorized = require("../shared/middlewares/isAuthourized");
const { ORG_ROLES, ORG_MANAGEMENT } = require("../shared/constants/roles");
const organisationPayload = require("../schemas/organisation");

router
  .route("/")
  .get([isAuthenticated.check, OrganisationController.getAllOrganisation])
  .post([
    isAuthenticated.check,
    SchemaValidationMiddleware.verify(organisationPayload),
    OrganisationController.newOrganisation,
  ]);

router.get("/:orgId", [
  isAuthenticated.check,
  isAuthorized.requireOrgMember,
  OrganisationController.getOrganisationById,
]);

router.get("/:orgId/allUsers", [
  isAuthenticated.check,
  isAuthorized(ORG_MANAGEMENT),
  OrganisationController.getAllOrganisationUsers,
]);

router.post("/:orgId/addUser", [
  isAuthenticated.check,
  isAuthorized(ORG_MANAGEMENT),
  OrganisationController.addUserToOrganisation,
]);

router.patch("/:orgId/assign-Admin", [
  isAuthenticated.check,
  isAuthorized([ORG_ROLES.OWNER]),
  OrganisationController.assignAdmin,
]);

router.patch("/:orgId/removeAdmin", [
  isAuthenticated.check,
  isAuthorized([ORG_ROLES.OWNER]),
  OrganisationController.removeAdmin,
]);

router.delete("/:orgId/remove-user", [
  isAuthenticated.check,
  isAuthorized(ORG_MANAGEMENT),
  OrganisationController.removeUserFromOrganisation,
]);

// Dedicated self-leave handler: derives member ID from req.user.userId only
router.post("/:orgId/leave", [
  isAuthenticated.check,
  isAuthorized.requireOrgMember,
  OrganisationController.leaveOrganisation,
]);

module.exports = router;
