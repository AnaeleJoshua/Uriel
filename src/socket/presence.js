const { getRedis } = require("../config/redis");
const defaultLogger = require("../config/logger");

const PRESENCE_KEY = "presence:online";
const PRESENCE_SOCKETS_PREFIX = "presence:sockets:";
const PRESENCE_TTL_MS = 5 * 60 * 1000;

/**
 * Redis-backed multi-connection online presence tracker with graceful
 * degradation when Redis is disconnected.
 * Tracks individual socket IDs per user so disconnecting one tab/device does
 * not mark the user offline while other connections remain active.
 */
function createPresenceTracker({
  getClient = getRedis,
  logger = defaultLogger,
  ttlMs = PRESENCE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  const ttlSeconds = Math.max(1, Math.ceil(ttlMs / 1000));

  function getOpenClient() {
    const client = getClient();
    if (!client || client.isOpen === false) {
      return null;
    }
    return client;
  }

  function socketsKey(userId) {
    return `${PRESENCE_SOCKETS_PREFIX}${userId}`;
  }

  async function setOnline(userId, socketId) {
    if (!userId) return { wentOnline: false, activeConnections: 0 };
    const redis = getOpenClient();
    if (!redis) return { wentOnline: false, activeConnections: 0 };
    try {
      let activeConnections = 1;
      let wentOnline = false;
      if (socketId && typeof redis.sAdd === "function") {
        const key = socketsKey(userId);
        const before =
          typeof redis.sCard === "function" ? await redis.sCard(key) : 0;
        await redis.sAdd(key, String(socketId));
        if (typeof redis.expire === "function") {
          await redis.expire(key, ttlSeconds);
        }
        activeConnections =
          typeof redis.sCard === "function" ? await redis.sCard(key) : before + 1;
        wentOnline = before === 0;
      } else {
        const existing =
          typeof redis.hGet === "function"
            ? await redis.hGet(PRESENCE_KEY, userId)
            : null;
        wentOnline = !existing || now() - Number(existing) > ttlMs;
      }
      await redis.hSet(PRESENCE_KEY, userId, String(now()));
      return { wentOnline, activeConnections };
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "[Presence] Failed to set user online",
      );
      return { wentOnline: false, activeConnections: 0 };
    }
  }

  async function setOffline(userId, socketId) {
    if (!userId) return { wentOffline: false, activeConnections: 0 };
    const redis = getOpenClient();
    if (!redis) return { wentOffline: false, activeConnections: 0 };
    try {
      if (socketId && typeof redis.sRem === "function") {
        const key = socketsKey(userId);
        await redis.sRem(key, String(socketId));
        const remaining =
          typeof redis.sCard === "function" ? await redis.sCard(key) : 0;
        if (remaining > 0) {
          await redis.hSet(PRESENCE_KEY, userId, String(now()));
          return { wentOffline: false, activeConnections: remaining };
        }
        if (typeof redis.del === "function") {
          await redis.del(key);
        }
      }
      await redis.hDel(PRESENCE_KEY, userId);
      return { wentOffline: true, activeConnections: 0 };
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "[Presence] Failed to set user offline",
      );
      return { wentOffline: false, activeConnections: 0 };
    }
  }

  async function heartbeat(userId, socketId) {
    return setOnline(userId, socketId);
  }

  async function isOnline(userId) {
    if (!userId) return false;
    const redis = getOpenClient();
    if (!redis) return false;
    try {
      const ts = await redis.hGet(PRESENCE_KEY, userId);
      if (!ts) return false;
      return now() - Number(ts) <= ttlMs;
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "[Presence] Failed to check online status",
      );
      return false;
    }
  }

  async function getOnlineUsers(userIds = []) {
    if (!userIds.length) return [];
    const redis = getOpenClient();
    if (!redis) return [];
    try {
      const values = await redis.hmGet(PRESENCE_KEY, userIds);
      const current = now();
      return userIds.filter((_, idx) => {
        const ts = values[idx];
        return ts !== null && ts !== undefined && current - Number(ts) <= ttlMs;
      });
    } catch (err) {
      logger.warn(
        { err: { name: err.name, message: err.message } },
        "[Presence] Failed to fetch online users",
      );
      return [];
    }
  }

  return {
    PRESENCE_KEY,
    PRESENCE_SOCKETS_PREFIX,
    setOnline,
    setOffline,
    heartbeat,
    isOnline,
    getOnlineUsers,
  };
}

const defaultPresence = createPresenceTracker();
defaultPresence.createPresenceTracker = createPresenceTracker;

module.exports = defaultPresence;
