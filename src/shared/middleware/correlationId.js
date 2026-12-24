const crypto = require("crypto");
const logger = require("../../config/logger");

const HEADER_NAME = "x-correlation-id";

/**
 * Attaches a correlation ID to each incoming request and exposes a
 * request-scoped child Pino logger on `req.log`.
 */
function correlationId(req, res, next) {
  const incoming = req.headers[HEADER_NAME];
  const id =
    typeof incoming === "string" && incoming.trim().length > 0
      ? incoming.trim().slice(0, 128)
      : crypto.randomUUID();

  req.correlationId = id;
  req.log = logger.child({ correlationId: id });
  res.setHeader("X-Correlation-Id", id);

  next();
}

module.exports = correlationId;
