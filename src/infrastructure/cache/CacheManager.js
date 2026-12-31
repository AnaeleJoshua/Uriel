const { getRedis } = require("../../config/redis");
const defaultLogger = require("../../config/logger");

/**
 * Redis-backed cache manager with injectable Redis client accessor and logger.
 */
class CacheManager {
  constructor({ getClient = getRedis, logger = defaultLogger } = {}) {
    this.getClient = getClient;
    this.logger = logger;
  }

  _getOpenClient() {
    const redis = this.getClient();
    if (!redis || redis.isOpen === false) {
      return null;
    }
    return redis;
  }

  /**
   * Get data from cache.
   * @param {string} key
   * @returns {Promise<any|null>}
   */
  async get(key) {
    try {
      const redis = this._getOpenClient();
      if (!redis) {
        return null;
      }
      const data = await redis.get(key);
      if (data) {
        this.logger.debug({ key }, "[CacheManager] HIT");
        return JSON.parse(data);
      }
      this.logger.debug({ key }, "[CacheManager] MISS");
      return null;
    } catch (err) {
      this.logger.error({ err, key }, "[CacheManager] Error during GET");
      return null;
    }
  }

  /**
   * Set data in cache with TTL.
   * @param {string} key
   * @param {any} value
   * @param {number} [ttlSeconds=300]
   */
  async set(key, value, ttlSeconds = 300) {
    try {
      const redis = this._getOpenClient();
      if (!redis) {
        return;
      }
      await redis.set(key, JSON.stringify(value), {
        EX: ttlSeconds,
      });
      this.logger.debug({ key, ttlSeconds }, "[CacheManager] SET");
    } catch (err) {
      this.logger.error({ err, key }, "[CacheManager] Error during SET");
    }
  }

  /**
   * Cache-aside helper: return cached value on hit, otherwise invoke fetcher,
   * store the resolved value with TTL, and return it.
   * @param {string} key
   * @param {Function} fetcher
   * @param {number} [ttlSeconds=300]
   */
  async getOrSet(key, fetcher, ttlSeconds = 300) {
    const cached = await this.get(key);
    if (cached !== null) {
      return cached;
    }

    const value = await fetcher();
    if (value !== null && value !== undefined) {
      await this.set(key, value, ttlSeconds);
    }
    return value;
  }

  /**
   * Delete specific key.
   * @param {string} key
   */
  async del(key) {
    try {
      const redis = this._getOpenClient();
      if (!redis) {
        return;
      }
      await redis.del(key);
      this.logger.debug({ key }, "[CacheManager] DEL");
    } catch (err) {
      this.logger.error({ err, key }, "[CacheManager] Error during DEL");
    }
  }

  /**
   * Invalidate multiple keys by pattern using SCAN.
   * @param {string} pattern - e.g. "user:*"
   */
  async invalidatePattern(pattern) {
    try {
      const redis = this._getOpenClient();
      if (!redis) {
        return;
      }
      let cursor = 0;
      do {
        const result = await redis.scan(cursor, {
          MATCH: pattern,
          COUNT: 100,
        });
        cursor = result.cursor;
        if (result.keys.length > 0) {
          await redis.del(result.keys);
        }
      } while (cursor !== 0);
      this.logger.info(
        { pattern },
        "[CacheManager] Pattern invalidation complete",
      );
    } catch (err) {
      this.logger.error(
        { err, pattern },
        "[CacheManager] Error during pattern invalidation",
      );
    }
  }
}

const defaultCacheManager = new CacheManager();
defaultCacheManager.CacheManager = CacheManager;
defaultCacheManager.createCacheManager = (options) => new CacheManager(options);

module.exports = defaultCacheManager;
