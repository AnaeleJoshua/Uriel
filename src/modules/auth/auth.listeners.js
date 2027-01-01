const AUTH_EVENTS = require("./auth.events");
const {
  buildWelcomeEmail,
  buildPasswordResetEmail,
} = require("./auth.emailBuilder");
const defaultHash = require("../../shared/utils/hash");
const defaultLogger = require("../../config/logger");
const { QUEUES } = require("../../infrastructure/queue/QueueManager");

const CONFIRMATION_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

async function deliverTemplateEmail({ emailProvider, queueManager, message }) {
  if (queueManager?.isEnabled()) {
    const job = await queueManager.enqueue(
      QUEUES.EMAIL,
      "send-template-email",
      message,
    );
    if (job) return job;
  }
  if (emailProvider) {
    return emailProvider.sendTemplateEmail(message);
  }
  return null;
}

async function enqueueAuditLog(queueManager, payload) {
  if (!queueManager?.isEnabled()) return null;
  return queueManager.enqueue(QUEUES.AUDIT, "record-audit-log", payload);
}

function registerAuthListeners({
  eventBus,
  emailProvider,
  logger = defaultLogger,
  tokenService = defaultHash,
  siteUrl = "uriel.com",
  companyName = "Uriel",
  queueManager,
  getQueueManager,
}) {
  if (!eventBus) return;

  const resolveQueueManager = () =>
    queueManager || (typeof getQueueManager === "function" ? getQueueManager() : null);

  eventBus.on(AUTH_EVENTS.USER_REGISTERED, async ({ user, hostUrl }) => {
    const qm = resolveQueueManager();
    await enqueueAuditLog(qm, {
      actorId: user?.userId ?? null,
      action: AUTH_EVENTS.USER_REGISTERED,
      resourceType: "user",
      resourceId: user?.userId ?? null,
    });

    if (!emailProvider || !emailProvider.isConfigured()) {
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
      await deliverTemplateEmail({
        emailProvider,
        queueManager: qm,
        message,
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
      const qm = resolveQueueManager();
      await enqueueAuditLog(qm, {
        actorId: user?.userId ?? null,
        action: AUTH_EVENTS.PASSWORD_RESET_REQUESTED,
        resourceType: "user",
        resourceId: user?.userId ?? null,
      });

      if (!emailProvider) return;

      try {
        const message = buildPasswordResetEmail({
          user,
          hostUrl,
          rawToken,
          siteUrl,
          companyName,
        });
        await deliverTemplateEmail({
          emailProvider,
          queueManager: qm,
          message,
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

  eventBus.on(AUTH_EVENTS.PASSWORD_RESET_COMPLETED, async ({ userId }) => {
    await enqueueAuditLog(resolveQueueManager(), {
      actorId: userId ?? null,
      action: AUTH_EVENTS.PASSWORD_RESET_COMPLETED,
      resourceType: "user",
      resourceId: userId ?? null,
    });
  });

  eventBus.on(AUTH_EVENTS.USER_LOGGED_OUT, async ({ userId }) => {
    await enqueueAuditLog(resolveQueueManager(), {
      actorId: userId ?? null,
      action: AUTH_EVENTS.USER_LOGGED_OUT,
      resourceType: "user",
      resourceId: userId ?? null,
    });
  });

  eventBus.on(AUTH_EVENTS.USER_LOGGED_OUT_ALL, async ({ userId }) => {
    await enqueueAuditLog(resolveQueueManager(), {
      actorId: userId ?? null,
      action: AUTH_EVENTS.USER_LOGGED_OUT_ALL,
      resourceType: "user",
      resourceId: userId ?? null,
    });
  });
}

module.exports = { registerAuthListeners };
