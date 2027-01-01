const http = require("http");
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
const defaultConfig = require("./src/config");
const defaultLogger = require("./src/config/logger");
const { authenticateDatabase } = require("./src/config/database");
const { initRedis } = require("./src/config/redis");
const defaultRedisClient = require("./src/config/redisClient");
const correlationId = require("./src/shared/middleware/correlationId");
const requestLogger = require("./src/shared/middleware/requestLogger");
const { apiLimiter } = require("./src/shared/middleware/rateLimiter");
const credentials = require("./src/shared/middleware/credentials");
const errorHandler = require("./src/shared/middleware/errorHandler");
const {
  createAuthMiddleware,
} = require("./src/shared/middleware/IsAuthenticatedMiddleware");
const {
  createUploadMiddleware,
} = require("./src/shared/middleware/uploadMiddleWare");
const { registerAllListeners } = require("./src/shared/events/eventRegistry");
const defaultEventBus = require("./src/shared/events/EventBus");
const defaultCacheManager = require("./src/infrastructure/cache/CacheManager");
const defaultStorageProvider = require("./src/infrastructure/storage/CloudinaryProvider");
const { createEmailProvider } = require("./src/infrastructure/email");
const { createQueueManager } = require("./src/infrastructure/queue/QueueManager");
const createSocketServer = require("./src/socket");
const defaultModels = require("./src/infrastructure/database/models");

const createUserModule = require("./src/modules/users");
const createAuthModule = require("./src/modules/auth");
const OrganisationRepository = require("./src/modules/organisations/organisation.repository");
const createMembershipModule = require("./src/modules/memberships");
const createOrganisationModule = require("./src/modules/organisations");
const createProjectModule = require("./src/modules/projects");
const createTaskModule = require("./src/modules/tasks");

const swaggerJsDocs = YAML.load(path.join(__dirname, "api.yaml"));

function createApp(deps = {}) {
  const config = deps.config || defaultConfig;
  const logger = deps.logger || defaultLogger;
  const models = deps.models || defaultModels;
  const sequelize = deps.sequelize || models.sequelize;
  const eventBus = deps.eventBus || defaultEventBus;
  const cache = deps.cache || defaultCacheManager;
  const storageProvider =
    deps.storageProvider || deps.cloudinaryProvider || defaultStorageProvider;
  const activeRedisClient = deps.redisClient || defaultRedisClient;
  const emailProvider =
    deps.emailProvider ||
    createEmailProvider({
      config,
      logger,
    });

  const isProduction =
    deps.isProduction ||
    (deps.config
      ? () => config.nodeEnv === "production"
      : () => process.env.NODE_ENV === "production");
  const getAccessSecret =
    deps.getAccessSecret ||
    (deps.config
      ? () => config.jwt?.accessSecret
      : () => process.env.ACCESS_TOKEN_SECRET);
  const getRefreshSecret =
    deps.getRefreshSecret ||
    (deps.config
      ? () => config.jwt?.refreshSecret
      : () => process.env.REFRESH_TOKEN_SECRET);
  const getAppBaseUrl =
    deps.getAppBaseUrl ||
    (deps.config
      ? () => config.appBaseUrl || null
      : () => process.env.APP_BASE_URL || null);

  const isAuthenticated =
    deps.isAuthenticated ||
    createAuthMiddleware({
      redisClient: activeRedisClient,
      getSecret: getAccessSecret,
      isProduction,
      logger,
    });

  const upload =
    deps.upload ||
    createUploadMiddleware({
      storageProvider,
    });

  const app = express();
  app.locals.io = deps.io || null;
  app.locals.queueManager = deps.queueManager || null;
  const getIo = () => app.locals.io;
  const getQueueManager = () => app.locals.queueManager;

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

  // Compose modules through explicit dependency injection
  const organisationRepository = new OrganisationRepository(models);
  const userModule = createUserModule({
    models,
    sequelize,
    eventBus,
    cache,
    storageProvider,
    logger,
    isAuthenticated,
    upload,
    organisationRepository,
    getQueueManager,
    getIo,
  });
  const membershipModule = createMembershipModule({
    models,
    sequelize,
    eventBus,
    cache,
    logger,
    isAuthenticated,
    organisationRepository,
    userRepository: userModule.repository,
    getQueueManager,
    getIo,
  });
  const organisationModule = createOrganisationModule({
    models,
    sequelize,
    eventBus,
    cache,
    logger,
    isAuthenticated,
    organisationRepository,
    membershipRepository: membershipModule.repository,
    userRepository: userModule.repository,
    membershipRouter: membershipModule.router,
    authorize: membershipModule.authorize,
    getQueueManager,
    getIo,
  });
  const authModule = createAuthModule({
    models,
    userRepository: userModule.repository,
    organisationRepository,
    membershipRepository: membershipModule.repository,
    sequelize,
    eventBus,
    redisClient: activeRedisClient,
    emailProvider,
    logger,
    isAuthenticated,
    isProduction,
    getRefreshSecret,
    getAppBaseUrl,
    getQueueManager,
    getIo,
  });
  const projectModule = createProjectModule({
    models,
    sequelize,
    eventBus,
    cache,
    logger,
    isAuthenticated,
    authorize: membershipModule.authorize,
    organisationRepository,
    membershipRepository: membershipModule.repository,
    userRepository: userModule.repository,
    getQueueManager,
    getIo,
  });
  const taskModule = createTaskModule({
    models,
    sequelize,
    eventBus,
    cache,
    logger,
    isAuthenticated,
    projectRepository: projectModule.repository,
    userRepository: userModule.repository,
    membershipRepository: membershipModule.repository,
    projectMemberRepository: projectModule.memberRepository,
    getQueueManager,
    getIo,
  });

  app.locals.modules = {
    user: userModule,
    auth: authModule,
    membership: membershipModule,
    organisation: organisationModule,
    project: projectModule,
    task: taskModule,
  };

  // Routes
  app.get("/api/v1/", (req, res) => res.redirect("/"));
  app.use(
    "/api/v1/api-docs",
    swaggerUI.serve,
    swaggerUI.setup(swaggerJsDocs),
  );
  app.use("/api/v1/auth", authModule.router);
  app.use("/api/v1/users", userModule.router);
  app.use("/api/v1/organisations", organisationModule.router);
  app.use("/api/v1/projects", projectModule.router);
  app.use("/api/v1/tasks", taskModule.router);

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
    const validation = defaultConfig.validateConfig();
    if (!validation.valid) {
      defaultLogger.error(
        { missing: validation.missing },
        "Missing required environment variables",
      );
      process.exit(1);
    }

    await authenticateDatabase();

    // Optional Redis connection (non-fatal if Redis is unavailable in dev)
    let redisConnected = false;
    try {
      await initRedis();
      redisConnected = true;
    } catch (err) {
      defaultLogger.warn(
        { err: { name: err.name, message: err.message } },
        "Redis unavailable at startup; token blacklisting, queues, and Redis socket adapter disabled until connected",
      );
    }

    const emailProvider = createEmailProvider({
      config: defaultConfig,
      logger: defaultLogger,
    });
    const queueManager = redisConnected
      ? createQueueManager({
          redisUrl: defaultConfig.redis.url,
          logger: defaultLogger,
        })
      : null;
    if (queueManager) {
      queueManager.startDefaultWorkers({
        emailProvider,
        auditLogModel: defaultModels.AuditLog,
      });
    }

    const app = createApp({ emailProvider, queueManager });
    const { user, auth, membership, organisation, project, task } =
      app.locals.modules;

    const server = http.createServer(app);
    const io = await createSocketServer(server, {
      config: defaultConfig,
      logger: defaultLogger,
      userRepository: user.repository,
      membershipRepository: membership.repository,
      projectRepository: project.repository,
      projectMemberRepository: project.memberRepository,
      useRedisAdapter: redisConnected,
    });
    app.locals.io = io;

    // Register domain event listeners via each module's public API
    registerAllListeners([
      user.registerListeners,
      auth.registerListeners,
      membership.registerListeners,
      organisation.registerListeners,
      project.registerListeners,
      task.registerListeners,
    ]);

    const port = defaultConfig.port;
    server.listen(port, () => {
      defaultLogger.info(
        { port, env: defaultConfig.nodeEnv },
        "Uriel server listening",
      );
    });

    return { app, server, io, queueManager };
  } catch (err) {
    defaultLogger.error(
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
