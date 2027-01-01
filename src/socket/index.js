const { Server } = require("socket.io");
const { createAdapter } = require("@socket.io/redis-adapter");
const { createClient } = require("redis");
const defaultConfig = require("../config");
const defaultLogger = require("../config/logger");
const defaultSocketAuth = require("./authMiddleware");
const defaultPresence = require("./presence");
const registerOrganisationNamespace = require("./namespaces/organisation.ns");
const registerProjectNamespace = require("./namespaces/project.ns");
const registerDirectMessageNamespace = require("./namespaces/directMessage.ns");

/**
 * Initializes Socket.IO server with JWT auth, Redis pub/sub adapter
 * (when available), online presence tracking, and /org, /project, /dm namespaces.
 */
async function createSocketServer(httpServer, deps = {}) {
  const config = deps.config || defaultConfig;
  const logger = deps.logger || defaultLogger;
  const socketAuth = deps.socketAuth || defaultSocketAuth;
  const presence = deps.presence || defaultPresence;
  const useRedisAdapter = deps.useRedisAdapter !== false;

  const io = new Server(httpServer, {
    cors: {
      origin: config.cors?.origin || ["http://localhost:3000"],
      credentials: true,
    },
    pingInterval: 25000,
    pingTimeout: 20000,
  });

  let pubClient = null;
  let subClient = null;

  if (useRedisAdapter && config.redis?.url) {
    try {
      pubClient = createClient({ url: config.redis.url });
      subClient = pubClient.duplicate();
      pubClient.on("error", (err) => {
        logger.error(
          { err: { message: err.message } },
          "[Socket.IO] Redis pub client error",
        );
      });
      subClient.on("error", (err) => {
        logger.error(
          { err: { message: err.message } },
          "[Socket.IO] Redis sub client error",
        );
      });
      await Promise.all([pubClient.connect(), subClient.connect()]);
      io.adapter(createAdapter(pubClient, subClient));
      logger.info("[Socket.IO] Redis adapter attached");
    } catch (err) {
      logger.warn(
        { err: { name: err.name, message: err.message } },
        "[Socket.IO] Redis adapter unavailable; using in-memory adapter",
      );
      if (pubClient?.isOpen) await pubClient.quit().catch(() => {});
      if (subClient?.isOpen) await subClient.quit().catch(() => {});
      pubClient = null;
      subClient = null;
    }
  }

  // Default namespace: personal notification room per authenticated user
  io.use(socketAuth);
  io.on("connection", async (socket) => {
    const userId = socket.user?.userId;
    if (userId) {
      await socket.join(`user:${userId}`);
      await presence.setOnline(userId, socket.id);
    }
    logger.info({ socketId: socket.id, userId }, "New socket connection");

    socket.on("disconnect", async () => {
      if (userId) await presence.setOffline(userId, socket.id);
      logger.info({ socketId: socket.id, userId }, "Socket disconnected");
    });
  });

  // Feature namespaces
  registerOrganisationNamespace(io, {
    socketAuth,
    presence,
    membershipRepository: deps.membershipRepository,
    logger,
  });
  registerProjectNamespace(io, {
    socketAuth,
    projectMemberRepository: deps.projectMemberRepository,
    projectRepository: deps.projectRepository,
    membershipRepository: deps.membershipRepository,
    logger,
  });
  registerDirectMessageNamespace(io, {
    socketAuth,
    userRepository: deps.userRepository,
    membershipRepository: deps.membershipRepository,
    logger,
  });

  io.closeAll = async () => {
    await new Promise((resolve) => io.close(resolve));
    if (pubClient?.isOpen) await pubClient.quit().catch(() => {});
    if (subClient?.isOpen) await subClient.quit().catch(() => {});
  };

  logger.info("[Socket.IO] Server initialized");
  return io;
}

module.exports = createSocketServer;
