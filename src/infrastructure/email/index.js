const path = require("path");
const defaultConfig = require("../../config");
const defaultLogger = require("../../config/logger");
const { EmailProvider, NoopTransport } = require("./EmailProvider");
const EjsTemplateRenderer = require("./EjsTemplateRenderer");
const { BannerLayout, createBannerLayout } = require("./EmailLayout");
const {
  createTransport,
  registerTransport,
  resolveProviderName,
  listTransports,
} = require("./transports");

/**
 * Composition factory for the email system.
 * Wires a provider-agnostic `EmailProvider` with an injected or registry-resolved
 * transport, template renderer, and optional HTML layout decorator.
 */
function createEmailProvider(options = {}) {
  const appConfig = options.config || defaultConfig;
  const emailConfig = options.emailConfig || appConfig.email || {};
  const logger = options.logger || defaultLogger;
  const templatesDir =
    options.templatesDir || path.join(__dirname, "../../email_templates");

  const transport =
    options.transport ||
    createTransport({
      provider: options.provider,
      emailConfig,
      registry: options.registry,
    });

  const templateRenderer =
    options.templateRenderer || new EjsTemplateRenderer({ templatesDir });

  const baseUrl =
    options.baseUrl !== undefined ? options.baseUrl : appConfig.appBaseUrl;
  const layout =
    options.layout !== undefined
      ? options.layout
      : baseUrl
        ? createBannerLayout({ baseUrl })
        : null;

  return new EmailProvider({
    transport,
    templateRenderer,
    templatesDir,
    layout,
    from: options.from !== undefined ? options.from : emailConfig.from,
    logger,
  });
}

module.exports = {
  EmailProvider,
  EjsTemplateRenderer,
  BannerLayout,
  createBannerLayout,
  NoopTransport,
  createEmailProvider,
  createTransport,
  registerTransport,
  resolveProviderName,
  listTransports,
};
