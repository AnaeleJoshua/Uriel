const { createLogger, format, transports } = require("winston");

const NODE_ENV = process.env.NODE_ENV;
const logger = createLogger({
  level: "info",
  format: format.combine(
    format.timestamp(),
    format.printf(({ timestamp, level, message }) => {
      return `[${timestamp}] ${level.toUpperCase()}: ${message}`;
    }),
  ),
  transports: [new transports.File({ filename: "logs/app.log" })],
});

if (NODE_ENV !== "production") {
  logger.add(new transports.Console());
}

module.exports = logger;
