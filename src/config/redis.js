const redis = require("redis");
const config = require("./index");
const logger = require("./logger");

let redisClient = null;
let connectingPromise = null;

function createRedisClient() {
  const client = redis.createClient({
    url: config.redis.url,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) => {
        if (retries > 5) {
          return new Error("Redis max reconnection attempts reached");
        }
        return Math.min(retries * 200, 2000);
      },
    },
  });

  client.on("error", (err) => {
    logger.error({ err: { message: err.message, code: err.code } }, "Redis client error");
  });

  return client;
}

async function initRedis() {
  if (redisClient?.isOpen) {
    return redisClient;
  }

  if (!connectingPromise) {
    redisClient = createRedisClient();
    connectingPromise = redisClient
      .connect()
      .then(() => {
        logger.info("Redis connection established");
        return redisClient;
      })
      .catch((err) => {
        connectingPromise = null;
        throw err;
      });
  }

  return connectingPromise;
}

function getRedis() {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
}

async function closeRedis() {
  if (redisClient?.isOpen) {
    await redisClient.quit();
    redisClient = null;
    connectingPromise = null;
  }
}

module.exports = {
  initRedis,
  getRedis,
  closeRedis,
};
