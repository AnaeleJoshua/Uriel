const router = require("express").Router();
const { authLimiter, strictLimiter } = require("../shared/middleware/rateLimiter");
const loginRoute = require("./loginRoute");
const newAccessToken = require("./accessTokenRoute");
const registrationRoute = require("./regRoute");
const logoutRoute = require("./logoutRoute");
const confirmEmail = require("../auth/confirm-email");
const {
  sendPasswordResetMail,
  confirmPassword,
} = require("../auth/passwordConfirmation");

// Combine individual routes under /auth
router.use("/login", authLimiter, loginRoute);
router.use("/register", authLimiter, registrationRoute);
router.use("/new-access-token", authLimiter, newAccessToken);
router.use("/logout", logoutRoute);
router.post("/reset-password", strictLimiter, sendPasswordResetMail);
router.post("/reset-password/confirm", strictLimiter, confirmPassword);
router.get("/confirm-email", confirmEmail);

module.exports = router;
