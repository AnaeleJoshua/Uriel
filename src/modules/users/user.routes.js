const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const defaultUpload = require("../../shared/middleware/uploadMiddleWare");
const { updateUserSchema, userParamsSchema } = require("./user.validation");

function createUserRoutes(
  userController,
  { isAuthenticated = defaultIsAuthenticated, upload = defaultUpload } = {},
) {
  const router = express.Router();

  router.get("/:id", [
    isAuthenticated.check,
    validate(userParamsSchema, "params", 400),
    userController.getUserById,
  ]);
  router.patch("/update/:id", [
    isAuthenticated.check,
    validate(userParamsSchema, "params", 400),
    validate(updateUserSchema),
    userController.updateUser,
  ]);
  // Ownership check runs BEFORE multer buffers or uploads anything to storage
  router.post("/:id/upload", [
    isAuthenticated.check,
    validate(userParamsSchema, "params", 400),
    upload.ensureAvatarOwnership,
    upload.single("avatar"),
    userController.uploadAvatar,
  ]);
  router.get("/:id/avatar", [
    isAuthenticated.check,
    validate(userParamsSchema, "params", 400),
    userController.getAvatar,
  ]);

  return router;
}

module.exports = createUserRoutes;
