const rateLimit = require("express-rate-limit");
const { MemoryStore } = require("express-rate-limit");
const { RedisStore } = require("rate-limit-redis");
const { getRedis } = require("../../config/redis");
const config = require("../../config");
const logger = require("../../config/logger");

/**
 * Rate-limit store that uses Redis when connected and transparently falls back
 * to an in-memory store when Redis is unavailable or in test mode.
 * Lazily instantiates RedisStore to avoid unhandled rejections at module load
 * before `initRedis()` has connected.
 */
class ResilientRateLimitStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.memoryStore = new MemoryStore();
    this.redisStore = null;
    this.options = null;
    this.warnedFallback = false;
  }

  init(options) {
    this.options = options;
    this.memoryStore.init(options);
  }

  getRedisStore() {
    if (config.nodeEnv === "test") {
      return null;
    }

    const client = getRedis();
    if (!client || !client.isOpen) {
      this.redisStore = null;
      return null;
    }

    if (!this.redisStore) {
      this.redisStore = new RedisStore({
        prefix: this.prefix,
        sendCommand: (...args) => {
          const activeClient = getRedis();
          if (!activeClient || !activeClient.isOpen) {
            return Promise.reject(new Error("Redis client not connected"));
          }
          return activeClient.sendCommand(args);
        },
      });
      if (this.options) {
        this.redisStore.init(this.options);
      }
      this.warnedFallback = false;
    }

    return this.redisStore;
  }

  handleRedisError(err) {
    this.redisStore = null;
    if (!this.warnedFallback) {
      this.warnedFallback = true;
      logger.warn(
        { prefix: this.prefix, err: { name: err.name, message: err.message } },
        "Redis rate-limit store unavailable; using in-memory fallback",
      );
    }
  }

  async increment(key) {
    const store = this.getRedisStore();
    if (store) {
      try {
        return await store.increment(key);
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    return this.memoryStore.increment(key);
  }

  async decrement(key) {
    const store = this.getRedisStore();
    if (store) {
      try {
        return await store.decrement(key);
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    return this.memoryStore.decrement(key);
  }

  async resetKey(key) {
    const store = this.getRedisStore();
    if (store) {
      try {
        return await store.resetKey(key);
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    return this.memoryStore.resetKey(key);
  }

  async get(key) {
    const store = this.getRedisStore();
    if (store && typeof store.get === "function") {
      try {
        return await store.get(key);
      } catch (err) {
        this.handleRedisError(err);
      }
    }
    return typeof this.memoryStore.get === "function"
      ? this.memoryStore.get(key)
      : undefined;
  }
}

function createRateLimiter({ windowMs, max, prefix, message, skip }) {
  const errorMessage = message || "Too many requests, please try again later";

  return rateLimit({
    windowMs,
    max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    store: new ResilientRateLimitStore(prefix),
    skip,
    handler: (req, res) => {
      return res.status(429).json({
        status: "error",
        message: errorMessage,
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      });
    },
  });
}

const apiLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 100,
  prefix: "rl:api:",
  message: "Too many requests, please slow down",
  skip: (req) => req.path === "/v1/health" || req.path === "/health",
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  prefix: "rl:auth:",
  message: "Too many authentication attempts, please try again later",
});

const strictLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  prefix: "rl:strict:",
  message: "Too many sensitive requests, please try again later",
});

module.exports = {
  ResilientRateLimitStore,
  createRateLimiter,
  apiLimiter,
  authLimiter,
  strictLimiter,
};
