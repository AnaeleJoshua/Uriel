const { getRedis } = require('../../config/redis');
const logger = require('../../config/logger');

/**
 * Redis-backed cache manager.
 */
class CacheManager {
  /**
   * Get data from cache.
   * @param {string} key
   * @returns {Promise<any|null>}
   */
  async get(key) {
    try {
      const redis = getRedis();
      const data = await redis.get(key);
      if (data) {
        logger.debug({ key }, '[CacheManager] HIT');
        return JSON.parse(data);
      }
      logger.debug({ key }, '[CacheManager] MISS');
      return null;
    } catch (err) {
      logger.error({ err, key }, '[CacheManager] Error during GET');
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
      const redis = getRedis();
      await redis.set(key, JSON.stringify(value), {
        EX: ttlSeconds,
      });
      logger.debug({ key, ttlSeconds }, '[CacheManager] SET');
    } catch (err) {
      logger.error({ err, key }, '[CacheManager] Error during SET');
    }
  }

  /**
   * Delete specific key.
   * @param {string} key
   */
  async del(key) {
    try {
      const redis = getRedis();
      await redis.del(key);
      logger.debug({ key }, '[CacheManager] DEL');
    } catch (err) {
      logger.error({ err, key }, '[CacheManager] Error during DEL');
    }
  }

  /**
   * Invalidate multiple keys by pattern using SCAN.
   * @param {string} pattern - e.g. "user:*"
   */
  async invalidatePattern(pattern) {
    try {
      const redis = getRedis();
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
      logger.info({ pattern }, '[CacheManager] Pattern invalidation complete');
    } catch (err) {
      logger.error({ err, pattern }, '[CacheManager] Error during pattern invalidation');
    }
  }
}

module.exports = new CacheManager();
