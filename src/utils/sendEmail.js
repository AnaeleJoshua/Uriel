const sgMail = require("@sendgrid/mail");
const logger = require("../config/logger");

let configuredKey = null;

function ensureConfigured() {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    return false;
  }
  if (configuredKey !== apiKey) {
    sgMail.setApiKey(apiKey);
    configuredKey = apiKey;
  }
  return true;
}

const sendEmail = async (to, subject, htmlContent) => {
  if (!ensureConfigured()) {
    logger.warn("Email delivery skipped: SENDGRID_API_KEY is not configured");
    return false;
  }

  const baseUrl = process.env.APP_BASE_URL || "http://localhost:4000";
  const imageUrl = `${baseUrl}/images/uriel_bg.png`;
  const from = process.env.EMAIL_FROM || "noreply@uriel.app";

  const mailOptions = {
    from,
    to,
    subject,
    html: `
      <div style="text-align: center;">
        <img src="${imageUrl}" alt="Banner" style="width: 100%; max-width: 600px;" />
      </div>
      <div>${htmlContent}</div>
    `,
  };

  try {
    const [response] = await sgMail.send(mailOptions);
    logger.info({ statusCode: response.statusCode }, "Email dispatched");
    return response.statusCode === 202;
  } catch (error) {
    logger.error(
      { err: { name: error.name, message: error.message, code: error.code } },
      "Failed to send email",
    );
    return false;
  }
};

module.exports = sendEmail;
