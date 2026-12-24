const { getRedis, initRedis, closeRedis } = require("./redis");

const redisClient = getRedis();

redisClient.connectIfNeeded = async () => {
  if (!redisClient.isOpen) {
    await initRedis();
  }
  return redisClient;
};

redisClient.closeRedis = closeRedis;

module.exports = redisClient;
