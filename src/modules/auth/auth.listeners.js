const AUTH_EVENTS = require("./auth.events");
const {
  buildWelcomeEmail,
  buildPasswordResetEmail,
} = require("./auth.emailBuilder");
const defaultHash = require("../../shared/utils/hash");
const defaultLogger = require("../../config/logger");

const CONFIRMATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function registerAuthListeners({
  eventBus,
  emailProvider,
  logger = defaultLogger,
  tokenService = defaultHash,
  siteUrl = "uriel.com",
  companyName = "Uriel",
}) {
  if (!eventBus || !emailProvider) return;

  eventBus.on(AUTH_EVENTS.USER_REGISTERED, async ({ user, hostUrl }) => {
    if (!emailProvider.isConfigured()) {
      return;
    }

    try {
      const rawToken = tokenService.generateRandomToken();
      await user.update({
        confirmationCode: tokenService.hashToken(rawToken),
        confirmationExpires: new Date(Date.now() + CONFIRMATION_TOKEN_TTL_MS),
      });

      const message = buildWelcomeEmail({
        user,
        hostUrl,
        rawToken,
        siteUrl,
        companyName,
      });
      await emailProvider.sendTemplateEmail(message);
    } catch (err) {
      logger.error(
        {
          userId: user?.userId,
          err: { name: err.name, message: err.message },
        },
        "Post-registration confirmation email failed",
      );
    }
  });

  eventBus.on(
    AUTH_EVENTS.PASSWORD_RESET_REQUESTED,
    async ({ user, rawToken, hostUrl }) => {
      try {
        const message = buildPasswordResetEmail({
          user,
          hostUrl,
          rawToken,
          siteUrl,
          companyName,
        });
        await emailProvider.sendTemplateEmail(message);
      } catch (err) {
        logger.error(
          {
            userId: user?.userId,
            err: { name: err.name, message: err.message },
          },
          "Error sending password reset email",
        );
      }
    },
  );
}

module.exports = { registerAuthListeners };
