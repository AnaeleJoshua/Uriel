const router = require("express").Router();
const login = require("../auth/logInController");
const SchemaValidationMiddleware = require("../shared/middleware/SchemaValidationMiddleware");
const loginPayload = require("../schemas/loginPayload");

router.post("/", [SchemaValidationMiddleware.verify(loginPayload)], login);

module.exports = router;
