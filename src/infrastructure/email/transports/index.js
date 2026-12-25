const NoopTransport = require("./NoopTransport");

/**
 * Registry of built-in email transport factories.
 * Providers are loaded lazily inside their factories so unused SDKs are never imported.
 */
const defaultRegistry = new Map([
  ["noop", () => new NoopTransport()],
  [
    "sendgrid",
    (emailConfig = {}) => {
      // eslint-disable-next-line global-require
      const SendGridTransport = require("./SendGridTransport");
      return new SendGridTransport({ apiKey: emailConfig.sendgridKey });
    },
  ],
  [
    "smtp",
    (emailConfig = {}) => {
      // eslint-disable-next-line global-require
      const SmtpTransport = require("./SmtpTransport");
      const smtp = emailConfig.smtp || {};
      return new SmtpTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        auth:
          smtp.user || smtp.pass
            ? { user: smtp.user, pass: smtp.pass }
            : null,
      });
    },
  ],
]);

/**
 * Registers or overrides a named transport factory.
 * @param {string} name
 * @param {(emailConfig?: object) => { isConfigured(): boolean, send(msg: object): Promise<object> }} factory
 * @param {Map<string, Function>} [registry]
 */
function registerTransport(name, factory, registry = defaultRegistry) {
  if (!name || typeof factory !== "function") {
    throw new Error("Transport name and factory function are required");
  }
  registry.set(String(name).toLowerCase(), factory);
}

/**
 * Resolves a provider name from explicit config or configured credentials.
 * Falls back to `"noop"` when no provider is configured.
 */
function resolveProviderName(provider, emailConfig = {}) {
  if (provider) {
    return String(provider).trim().toLowerCase();
  }
  if (emailConfig.provider) {
    return String(emailConfig.provider).trim().toLowerCase();
  }
  if (emailConfig.sendgridKey) {
    return "sendgrid";
  }
  if (emailConfig.smtp?.host) {
    return "smtp";
  }
  return "noop";
}

/**
 * Instantiates a transport from the registry by provider name.
 */
function createTransport({
  provider,
  emailConfig = {},
  registry = defaultRegistry,
} = {}) {
  const name = resolveProviderName(provider, emailConfig);
  const factory = registry.get(name);
  if (!factory) {
    throw new Error(
      `Unknown email transport provider "${name}". Registered providers: ${Array.from(registry.keys()).join(", ")}`,
    );
  }
  return factory(emailConfig);
}

function listTransports(registry = defaultRegistry) {
  return Array.from(registry.keys());
}

module.exports = {
  NoopTransport,
  registerTransport,
  resolveProviderName,
  createTransport,
  listTransports,
};
