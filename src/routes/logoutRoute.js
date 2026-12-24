const router = require("express").Router();
const isAuthenticated = require("../shared/middleware/IsAuthenticatedMiddleware");
const logout = require("../auth/logoutController");

router.post("/", [isAuthenticated.check], logout);

module.exports = router;
