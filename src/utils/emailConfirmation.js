const sendEmail = require("./sendEmail");
const { generateRandomToken, hashToken } = require("./utility");
const ejs = require("ejs");
const path = require("path");
const logger = require("../config/logger");

const templatePath = path.join(__dirname, "../email_templates", "welcome.ejs");

const renderTemplate = (data) => {
  return new Promise((resolve, reject) => {
    ejs.renderFile(templatePath, data, (err, html) => {
      if (err) {
        logger.error(
          { err: { name: err.name, message: err.message } },
          "Error rendering confirmation email template",
        );
        reject(err);
      } else {
        resolve(html);
      }
    });
  });
};

const sendConfirmationEmail = async (user, hostUrl) => {
  const rawToken = generateRandomToken();
  const hashedToken = hashToken(rawToken);
  const expirationDate = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await user.update({
    confirmationCode: hashedToken,
    confirmationExpires: expirationDate,
  });

  const confirmationUrl = `${hostUrl}/api/v1/auth/confirm-email?token=${rawToken}`;
  const data = {
    name: user.firstName,
    confirmationUrl,
    logoUrl: `${hostUrl}/images/uriel_bg.png`,
    siteUrl: "Uriel.com",
    User_name: user.firstName,
    User_email: user.email,
    companyName: "Uriel",
  };

  const htmlContent = await renderTemplate(data);
  const sent = await sendEmail(user.email, "Email Confirmation", htmlContent);
  return {
    sent,
    expiration: expirationDate,
  };
};

module.exports = sendConfirmationEmail;
