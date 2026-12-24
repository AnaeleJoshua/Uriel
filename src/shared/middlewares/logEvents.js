const { format } = require("date-fns");
const { v4: uuid } = require("uuid");
const fsPromises = require("fs").promises;
const path = require("path");

const logEvents = async (message, logName) => {
  const dateTime = format(new Date(), "yyyyMMdd\tHH:mm:ss");
  const logItem = `${dateTime}\t${uuid()}\t${message}\n`;

  try {
    const logDir = path.join(__dirname, "../../../logs/uriel");
    await fsPromises.mkdir(logDir, { recursive: true });
    await fsPromises.appendFile(path.join(logDir, logName), logItem);
  } catch (err) {
    // Avoid crashing requests if file logging fails
    if (process.env.NODE_ENV !== "test") {
      console.error("Logging error:", err.message);
    }
  }
};

const logger = (req, res, next) => {
  // Log path only (never query strings, which may carry tokens)
  logEvents(
    `${req.method}\t${req.headers.origin || "unknown origin"}\t${req.path}`,
    "reqLog.txt",
  );
  next();
};

module.exports = { logger, logEvents };
