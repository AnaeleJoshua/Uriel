const { getRedis } = require("../config/redis");
const defaultLogger = require("../config/logger");

const PRESENCE_KEY = "presence:online";
const PRESENCE_TTL_MS = 5 * 60 * 1000;

/**
 * Redis-backed online presence tracker with graceful degradation when Redis
 * is disconnected.
 */
function createPresenceTracker({
  getClient = getRedis,
  logger = defaultLogger,
  ttlMs = PRESENCE_TTL_MS,
  now = () => Date.now(),
} = {}) {
  function getOpenClient() {
    const client = getClient();
    if (!client || client.isOpen === false) {
      return null;
    }
    return client;
  }

  async function setOnline(userId) {
    if (!userId) return;
    const redis = getOpenClient();
    if (!redis) return;
    try {
      await redis.hSet(PRESENCE_KEY, userId, String(now()));
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "[Presence] Failed to set user online",
      );
    }
  }

  async function setOffline(userId) {
    if (!userId) return;
    const redis = getOpenClient();
    if (!redis) return;
    try {
      await redis.hDel(PRESENCE_KEY, userId);
    } catch (err) {
      logger.warn(
        { userId, err: { name: err.name, message: err.message } },
        "[Presence] Failed to set user offline",
      );
    }
  }

  async function heartbeat(userId) {
    return setOnline(userId);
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
