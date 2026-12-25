const path = require("path");
const NoopTransport = require("./transports/NoopTransport");

const SILENT_LOGGER = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

/**
 * Provider-agnostic email delivery service.
 *
 * Single responsibility: coordinate rendering, optional layout decoration,
 * and transport dispatch with structured logging and error containment.
 *
 * Depends strictly on injected abstractions:
 * - `transport`: `{ isConfigured(): boolean, send({ from, to, subject, html, text }): Promise<{ accepted: boolean, statusCode?: number, reason?: string }> }`
 * - `templateRenderer`: `{ render(templateName, data): Promise<string> }` or `(templatePath, data) => Promise<string>`
 * - `layout`: optional `{ wrap(html): string }` or `(html) => string`
 * - `logger`: `{ debug, info, warn, error }`
 */
class EmailProvider {
  constructor({
    transport,
    templateRenderer,
    templatesDir,
    layout = null,
    from,
    logger = SILENT_LOGGER,
  } = {}) {
    this.transport = transport || new NoopTransport();
    this.templateRenderer = templateRenderer || null;
    this.templatesDir = templatesDir || null;
    this.layout = layout;
    this.from = from || null;
    this.logger = logger;
  }

  isConfigured() {
    return typeof this.transport?.isConfigured === "function"
      ? Boolean(this.transport.isConfigured())
      : Boolean(this.transport && typeof this.transport.send === "function");
  }

  async renderTemplate(templateName, data = {}) {
    if (!this.templateRenderer) {
      throw new Error("No templateRenderer configured on EmailProvider");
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

  applyLayout(htmlContent) {
    if (!this.layout) {
      return htmlContent;
    }
    if (typeof this.layout.wrap === "function") {
      return this.layout.wrap(htmlContent);
    }
    if (typeof this.layout === "function") {
      return this.layout(htmlContent);
    }
    return htmlContent;
  }

  async sendEmail(to, subject, htmlContent, textContent) {
    if (!this.isConfigured()) {
      this.logger.warn(
        "Email delivery skipped: email transport is not configured",
      );
      return false;
    }

    const html = this.applyLayout(htmlContent);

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
