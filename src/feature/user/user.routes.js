const router = require("express").Router();
const isAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const SchemaValidationMiddleware = require("../../shared/middleware/SchemaValidationMiddleware");
const updateUserPayload = require("../../schemas/updateUserPayload");
const UserController = require("./user.controller");

module.exports = async () => {
  const controller = await UserController();
  router.get("/me", [isAuthenticated.check], controller.getUserById);
  router.patch(
    "/update/me",
    [isAuthenticated.check, SchemaValidationMiddleware.verify(updateUserPayload)],
    controller.updateUser,
  );
  return router;
};
