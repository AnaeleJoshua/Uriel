const path = require("path");
const ejs = require("ejs");
const sgMail = require("@sendgrid/mail");
const config = require("../../config");
const logger = require("../../config/logger");

class EmailProvider {
  constructor() {
    this.configuredKey = null;
    this.templatesDir = path.join(__dirname, "../../email_templates");
  }

  ensureConfigured() {
    const apiKey = process.env.SENDGRID_API_KEY || config.email.sendgridKey;
    if (!apiKey) {
      return false;
    }
    if (this.configuredKey !== apiKey) {
      sgMail.setApiKey(apiKey);
      this.configuredKey = apiKey;
    }
    return true;
  }

  async renderTemplate(templateName, data = {}) {
    const templatePath = path.join(this.templatesDir, `${templateName}.ejs`);
    return ejs.renderFile(templatePath, data);
  }

  async sendEmail(to, subject, htmlContent) {
    if (!this.ensureConfigured()) {
      logger.warn("Email delivery skipped: SENDGRID_API_KEY is not configured");
      return false;
    }

    const baseUrl = process.env.APP_BASE_URL || config.appBaseUrl;
    const imageUrl = `${baseUrl}/images/uriel_bg.png`;
    const from = process.env.EMAIL_FROM || config.email.from;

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
  }

  async sendTemplateEmail({ to, subject, template, data }) {
    const htmlContent = await this.renderTemplate(template, data);
    return this.sendEmail(to, subject, htmlContent);
  }
}

module.exports = new EmailProvider();
