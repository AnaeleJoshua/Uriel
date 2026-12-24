const express = require("express");
const isAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const upload = require("../../shared/middleware/uploadMiddleWare");
const { updateUserSchema } = require("./user.validation");

function createUserRoutes(userController) {
  const router = express.Router();

  router.get("/:id", [isAuthenticated.check, userController.getUserById]);
  router.patch("/update/:id", [
    isAuthenticated.check,
    validate(updateUserSchema),
    userController.updateUser,
  ]);
  // Ownership check runs BEFORE multer buffers or uploads anything to Cloudinary
  router.post("/:id/upload", [
    isAuthenticated.check,
    upload.ensureAvatarOwnership,
    upload.single("avatar"),
    userController.uploadAvatar,
  ]);
  router.get("/:id/avatar", [isAuthenticated.check, userController.getAvatar]);

  return router;
}

module.exports = createUserRoutes;
