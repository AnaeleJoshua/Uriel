/**
 * Generic SMTP email transport adapter (backed by `nodemailer`).
 * Implements the provider-agnostic `send({ from, to, subject, html, text })` contract.
 *
 * Lazy-loads `nodemailer` only when sending without an injected `transporter`,
 * so importing or running without SMTP does not require the package at load time.
 */
class SmtpTransport {
  constructor({
    host = null,
    port = 587,
    secure = false,
    auth = null,
    transporter = null,
  } = {}) {
    this.host = host || null;
    this.port = port;
    this.secure = Boolean(secure);
    this.auth = auth;
    this.transporter = transporter;
  }

  isConfigured() {
    return Boolean(this.transporter || this.host);
  }

  getTransporter() {
    if (!this.transporter) {
      if (!this.host) {
        return null;
      }
      // eslint-disable-next-line global-require
      const nodemailer = require("nodemailer");
      this.transporter = nodemailer.createTransport({
        host: this.host,
        port: this.port,
        secure: this.secure,
        ...(this.auth?.user ? { auth: this.auth } : {}),
      });
    }
    return this.transporter;
  }

  async send({ from, to, subject, html, text }) {
    const transporter = this.getTransporter();
    if (!transporter) {
      return { accepted: false, reason: "missing_smtp_host" };
    }

    const info = await transporter.sendMail({
      from,
      to,
      subject,
      html,
      ...(text ? { text } : {}),
    });

    const acceptedCount = Array.isArray(info?.accepted)
      ? info.accepted.length
      : info?.messageId
        ? 1
        : 0;

    return {
      accepted: acceptedCount > 0,
      statusCode: acceptedCount > 0 ? 250 : undefined,
      messageId: info?.messageId,
    };
  }
}

module.exports = SmtpTransport;
