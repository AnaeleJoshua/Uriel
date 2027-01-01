const express = require("express");
const defaultIsAuthenticated = require("../../shared/middleware/IsAuthenticatedMiddleware");
const validate = require("../../shared/middleware/validate");
const { authLimiter, strictLimiter } = require("../../shared/middleware/rateLimiter");
const {
  registerSchema,
  loginSchema,
  resetPasswordRequestSchema,
  confirmPasswordResetSchema,
  confirmEmailQuerySchema,
  sessionParamsSchema,
} = require("./auth.validation");

function createAuthRoutes(
  authController,
  { isAuthenticated = defaultIsAuthenticated } = {},
) {
  const router = express.Router();

  router.post(
    "/login",
    authLimiter,
    validate(loginSchema, "body", 400),
    authController.login,
  );
  router.post(
    "/register",
    authLimiter,
    validate(registerSchema, "body", 400),
    authController.register,
  );
  router.post("/new-access-token", authLimiter, authController.refresh);
  router.post("/logout", isAuthenticated.check, authController.logout);
  router.post("/logout-all", isAuthenticated.check, authController.logoutAll);
  router.get("/sessions", isAuthenticated.check, authController.listSessions);
  router.delete(
    "/sessions/:sessionId",
    isAuthenticated.check,
    validate(sessionParamsSchema, "params", 400),
    authController.revokeSession,
  );
  router.post(
    "/reset-password",
    strictLimiter,
    validate(resetPasswordRequestSchema, "body", 400),
    authController.requestPasswordReset,
  );
  router.post(
    "/reset-password/confirm",
    strictLimiter,
    validate(confirmPasswordResetSchema, "body", 400),
    authController.confirmPasswordReset,
  );
  router.get(
    "/confirm-email",
    authLimiter,
    validate(confirmEmailQuerySchema, "query", 400),
    authController.confirmEmail,
  );

  return router;
}

module.exports = createAuthRoutes;
