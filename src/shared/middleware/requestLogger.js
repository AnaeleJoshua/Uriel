const logger = require("../../config/logger");

/**
 * Logs HTTP request completion using Pino without recording query strings,
 * auth headers, or request bodies.
 */
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const log = req.log || logger;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";

    log[level](
      {
        method: req.method,
        path: req.path,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        correlationId: req.correlationId,
      },
      "HTTP request completed",
    );
  });

  next();
}

module.exports = requestLogger;
