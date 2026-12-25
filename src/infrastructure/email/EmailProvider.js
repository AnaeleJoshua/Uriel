const path = require("path");
const NoopTransport = require("./transports/NoopTransport");

const SILENT_LOGGER = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Provider-agnostic email service.
 *
 * Depends strictly on injected abstractions:
 * - `transport`: `{ isConfigured(): boolean, send({ from, to, subject, html, text }): Promise<{ accepted: boolean, statusCode?: number, reason?: string }> }`
 * - `templateRenderer`: `{ render(templateName, data): Promise<string> }` or `(templatePath, data) => Promise<string>`
 * - `logger`: `{ debug, info, warn, error }`
 *
 * Contains no references to any concrete email provider, template engine,
 * configuration singleton, or environment variables.
 */
class EmailProvider {
  constructor({
    transport,
    templateRenderer,
    templatesDir,
    from,
    baseUrl,
    logger = SILENT_LOGGER,
  } = {}) {
    this.transport = transport || new NoopTransport();
    this.templateRenderer = templateRenderer || null;
    this.templatesDir = templatesDir || null;
    this.from = from || null;
    this.baseUrl = baseUrl || null;
    this.logger = logger;
  }

  isConfigured() {
    return typeof this.transport?.isConfigured === "function"
      ? Boolean(this.transport.isConfigured())
      : Boolean(this.transport && typeof this.transport.send === "function");
  }

  async renderTemplate(templateName, data = {}) {
    if (!this.templateRenderer) {
      throw new Error(
        "No templateRenderer configured on EmailProvider",
      );
    }

    if (typeof this.templateRenderer.render === "function") {
      return this.templateRenderer.render(templateName, data);
    }

    if (typeof this.templateRenderer === "function") {
      const target = this.templatesDir
        ? path.join(this.templatesDir, `${templateName}.ejs`)
        : templateName;
      return this.templateRenderer(target, data);
    }

    throw new Error("Invalid templateRenderer supplied to EmailProvider");
  }

  wrapHtmlWithBanner(htmlContent) {
    if (!this.baseUrl) {
      return htmlContent;
    }
    const normalizedBaseUrl = String(this.baseUrl).replace(/\/+$/, "");
    const imageUrl = `${normalizedBaseUrl}/images/uriel_bg.png`;
    return `
      <div style="text-align: center;">
        <img src="${imageUrl}" alt="Banner" style="width: 100%; max-width: 600px;" />
      </div>
      <div>${htmlContent}</div>
    `;
  }

  async sendEmail(to, subject, htmlContent, textContent) {
    if (!this.isConfigured()) {
      this.logger.warn(
        "Email delivery skipped: email transport is not configured",
      );
      return false;
    }

    const html = this.wrapHtmlWithBanner(htmlContent);

    try {
      const result = await this.transport.send({
        from: this.from,
        to,
        subject,
        html,
        ...(textContent !== undefined ? { text: textContent } : {}),
      });
      if (result?.accepted) {
        this.logger.info(
          { statusCode: result.statusCode },
          "Email dispatched",
        );
      }
      return Boolean(result?.accepted);
    } catch (error) {
      this.logger.error(
        { err: { name: error.name, message: error.message, code: error.code } },
        "Failed to send email",
      );
      return false;
    }
  }

  async sendTemplateEmail({ to, subject, template, data, text }) {
    const htmlContent = await this.renderTemplate(template, data);
    return this.sendEmail(to, subject, htmlContent, text);
  }
}

module.exports = {
  EmailProvider,
  NoopTransport,
};
