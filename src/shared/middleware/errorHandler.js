const logger = require("../../config/logger");

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || err.status || 500;
  let message = "Internal server error";

  if (err.type === "entity.parse.failed" || (err instanceof SyntaxError && statusCode === 400)) {
    statusCode = 400;
    message = "Malformed JSON payload";
  } else if (err.name === "MulterError") {
    statusCode = 400;
    message =
      err.code === "LIMIT_FILE_SIZE"
        ? "File exceeds maximum allowed size"
        : "Invalid file upload";
  } else if (err.message === "Not allowed by CORS") {
    statusCode = 403;
    message = "Origin not allowed by CORS";
  } else if (err.isOperational && statusCode >= 400 && statusCode < 500) {
    message = err.message;
  } else if (statusCode >= 400 && statusCode < 500 && err.expose) {
    message = err.message;
  }

  logger.error(
    {
      method: req.method,
      path: req.path,
      statusCode,
      err: {
        name: err.name,
        message: err.message,
        ...(process.env.NODE_ENV !== "production" ? { stack: err.stack } : {}),
      },
    },
    "Unhandled request error",
  );

  return res.status(statusCode).json({
    status: "error",
    message,
  });
};

module.exports = errorHandler;
