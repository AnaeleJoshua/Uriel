const router = require("express").Router();
const isAuthenticated = require("../shared/middlewares/IsAuthenticatedMiddleware");
const SchemaValidationMiddleware = require("../shared/middlewares/SchemaValidationMiddleware");
const UserController = require("../controllers/usersController");
const upload = require("../shared/middlewares/uploadMiddleWare");
const updateUserPayload = require("../schemas/updateUserPayload");

router.get("/:id", [isAuthenticated.check, UserController.getUserById]);
router.patch("/update/:id", [
  isAuthenticated.check,
  SchemaValidationMiddleware.verify(updateUserPayload),
  UserController.updateUser,
]);
// Ownership check runs BEFORE multer uploads anything to Cloudinary
router.post("/:id/upload", [
  isAuthenticated.check,
  upload.ensureAvatarOwnership,
  upload.single("avatar"),
  UserController.uploadAvatar,
]);
router.get("/:id/avatar", [isAuthenticated.check, UserController.getAvatar]);

module.exports = router;
