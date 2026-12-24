const router = require("express").Router();
const register = require("../auth/RegController");
const SchemaValidationMiddleware = require("../shared/middlewares/SchemaValidationMiddleware");
const registerPayload = require("../schemas/registerPayload");

router.post(
  "/",
  [SchemaValidationMiddleware.verify(registerPayload)],
  register,
);

module.exports = router;
