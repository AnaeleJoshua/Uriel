/**
 * SendGrid email transport adapter.
 * Implements the provider-agnostic `send({ from, to, subject, html, text })` contract.
 *
 * Lazy-loads `@sendgrid/mail` only when sending without an injected `client`,
 * so importing or running without SendGrid does not require the SDK.
 */
class SendGridTransport {
  constructor({ apiKey = null, client = null } = {}) {
    this.apiKey = apiKey || null;
    this.client = client;
    this.configuredKey = null;
  }

  isConfigured() {
    return Boolean(this.apiKey);
  }

  getClient() {
    if (!this.client) {
      // eslint-disable-next-line global-require
      this.client = require("@sendgrid/mail");
    }
    return this.client;
  }

  ensureConfigured() {
    if (!this.apiKey) {
      return false;
    }
    const client = this.getClient();
    if (this.configuredKey !== this.apiKey) {
      client.setApiKey(this.apiKey);
      this.configuredKey = this.apiKey;
    }
    return true;
  }

  async send({ from, to, subject, html, text }) {
    if (!this.ensureConfigured()) {
      return { accepted: false, reason: "missing_api_key" };
    }

    const client = this.getClient();
    const [response] = await client.send({
      from,
      to,
      subject,
      html,
      ...(text ? { text } : {}),
    });

    return {
      accepted: response.statusCode === 202,
      statusCode: response.statusCode,
    };
  }
}

module.exports = SendGridTransport;
