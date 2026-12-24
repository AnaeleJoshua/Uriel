const express = require("express");
const dotenv = require("dotenv");
dotenv.config();

const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const swaggerUI = require("swagger-ui-express");
const YAML = require("yamljs");

const corsOptions = require("./src/config/cors");
const config = require("./src/config");
const appLogger = require("./src/config/logger");
const { authenticateDatabase } = require("./src/config/database");
const { initRedis } = require("./src/config/redis");
const correlationId = require("./src/shared/middleware/correlationId");
const requestLogger = require("./src/shared/middleware/requestLogger");
const { apiLimiter } = require("./src/shared/middleware/rateLimiter");
const credentials = require("./src/shared/middleware/credentials");
const errorHandler = require("./src/shared/middleware/errorHandler");
const { registerAllListeners } = require("./src/shared/events/eventRegistry");
const router = require("./src/routes/routes");

const swaggerJsDocs = YAML.load(path.join(__dirname, "api.yaml"));

function createApp() {
  const app = express();

  // Respect X-Forwarded-For behind reverse proxies so rate limiting keys per client IP
  app.set("trust proxy", 1);

  // Security headers
  app.use(helmet({ contentSecurityPolicy: false }));

  // Parse form & JSON payloads
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Static files
  app.use(express.static(path.join(__dirname, "src/public")));

  // Observability & CORS
  app.use(correlationId);
  app.use(requestLogger);
  app.use(credentials);
  if (process.env.NODE_ENV !== "test") {
    app.use(morgan("tiny"));
  }
  app.use(cors(corsOptions));
  app.options("*", cors(corsOptions));

  // Rate limiting
  app.use("/api/", apiLimiter);

  // Health check endpoint (OPS-02)
  app.get("/api/v1/health", (req, res) => {
    res.status(200).json({
      status: "ok",
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  // Routes
  app.get("/api/v1/", (req, res) => res.redirect("/"));
  app.use(
    "/api/v1/api-docs",
    swaggerUI.serve,
    swaggerUI.setup(swaggerJsDocs),
  );
  app.use("/api/v1/auth", require("./src/routes/authRoute"));
  app.use("/api/v1/", router);
  app.use("/api/v1/organisations", require("./src/routes/organisationsRoutes"));

  app.get("/", (req, res) =>
    res.sendFile(path.join(__dirname, "src/views/index.html")),
  );

  // 404 handler for unknown API routes
  app.use("/api/*", (req, res) => {
    res.status(404).json({
      status: "error",
      message: "Route not found",
    });
  });

  // Centralized error handler
  app.use(errorHandler);

  return app;
}

async function startServer() {
  try {
    const validation = config.validateConfig();
    if (!validation.valid) {
      appLogger.error(
        { missing: validation.missing },
        "Missing required environment variables",
      );
      process.exit(1);
    }

    await authenticateDatabase();

    // Optional Redis connection (non-fatal if Redis is unavailable in dev)
    initRedis().catch((err) => {
      appLogger.warn(
        { err: { name: err.name, message: err.message } },
        "Redis unavailable at startup; token blacklisting disabled until connected",
      );
    });

    // Register domain event listeners before accepting requests
    registerAllListeners();

    const app = createApp();
    // Mount async project router only after DB is initialized
    const projectRouter = await require("./src/feature/project/project.routes")();
    app.use("/api/v1/projects", projectRouter);

    const port = config.port;
    const server = app.listen(port, () => {
      appLogger.info({ port, env: config.nodeEnv }, "Uriel server listening");
    });

    return { app, server };
  } catch (err) {
    appLogger.error(
      { err: { name: err.name, message: err.message } },
      "Error initializing application",
    );
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, startServer };
