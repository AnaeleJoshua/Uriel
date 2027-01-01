const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const {
  createOrganisationSchema,
  orgParamsSchema,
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

  if (membershipRouter) {
    router.use("/", membershipRouter);
  }

  return router;
}

module.exports = createOrganisationRoutes;
