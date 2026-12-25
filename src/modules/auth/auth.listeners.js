const AUTH_EVENTS = require("./auth.events");
const defaultTokenService = require("../../utils/utility");
const defaultLogger = require("../../config/logger");

function registerAuthListeners({
  eventBus,
  emailProvider,
  logger = defaultLogger,
  tokenService = defaultTokenService,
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
      const hashedToken = tokenService.hashToken(rawToken);
      const expirationDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

      await user.update({
        confirmationCode: hashedToken,
        confirmationExpires: expirationDate,
      });

      const confirmationUrl = `${hostUrl}/api/v1/auth/confirm-email?token=${rawToken}`;
      await emailProvider.sendTemplateEmail({
        to: user.email,
        subject: "Email Confirmation",
        template: "welcome",
        data: {
          name: user.firstName,
          confirmationUrl,
          logoUrl: `${hostUrl}/images/uriel_bg.png`,
          siteUrl,
          User_name: user.firstName,
          User_email: user.email,
          companyName,
        },
      });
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
        const confirmationUrl = `${hostUrl}/new_password_form.html?token=${rawToken}`;
        await emailProvider.sendTemplateEmail({
          to: user.email,
          subject: "Password Recovery",
          template: "password",
          data: {
            name: user.firstName,
            confirmationUrl,
            siteUrl,
            logoUrl: `${hostUrl}/images/uriel_bg.png`,
            User_name: user.firstName,
            User_email: user.email,
            companyName,
            expiryHours: 1,
          },
        });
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
