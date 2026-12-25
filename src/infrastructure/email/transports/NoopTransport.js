/**
 * Fallback no-op email transport used when no external provider is configured.
 */
class NoopTransport {
  isConfigured() {
    return false;
  }

  async send() {
    return { accepted: false, reason: "not_configured" };
  }
}

module.exports = NoopTransport;
