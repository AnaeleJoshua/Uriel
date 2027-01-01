const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const { ORG_ROLES } = require("../../shared/constants/roles");
const {
  createOrganisationSchema,
  orgParamsSchema,
  transferOwnershipSchema,
} = require("./organisation.validation");

function createOrganisationRoutes(
  organisationController,
  membershipRouter,
  authorize,
  { isAuthenticated = defaultIsAuthenticated } = {},
) {
  const router = express.Router();

  router
    .route("/")
    .get([isAuthenticated.check, organisationController.getAllOrganisation])
    .post([
      isAuthenticated.check,
      validate(createOrganisationSchema, "body", 400),
      organisationController.newOrganisation,
    ]);

  router.get("/:orgId", [
    isAuthenticated.check,
    validate(orgParamsSchema, "params", 400),
    authorize.requireOrgMember,
    organisationController.getOrganisationById,
  ]);

  router.post("/:orgId/transfer-ownership", [
    isAuthenticated.check,
    validate(orgParamsSchema, "params", 400),
    authorize([ORG_ROLES.OWNER]),
    validate(transferOwnershipSchema, "body", 400),
    organisationController.transferOwnership,
  ]);

  if (membershipRouter) {
    router.use("/", membershipRouter);
  }

  return router;
}

module.exports = createOrganisationRoutes;
