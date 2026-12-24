const { Sequelize } = require("sequelize");
const config = require("./index");
const logger = require("./logger");

let sequelizeInstance = null;

function createSequelizeInstance() {
  if (config.nodeEnv === "production") {
    if (!config.db.url) {
      throw new Error("DATABASE_URL environment variable is required in production");
    }

    return new Sequelize(config.db.url.trim(), {
      dialect: "postgres",
      dialectOptions: {
        ssl: {
          require: true,
          rejectUnauthorized: false,
        },
      },
      pool: config.db.pool,
      logging: false,
    });
  }

  return new Sequelize(
    config.db.name || (config.nodeEnv === "test" ? "uriel_db_test" : "uriel_db_dev"),
    config.db.username || "postgres",
    config.db.password || "postgres",
    {
      host: config.db.host || "127.0.0.1",
      port: config.db.port || 5432,
      dialect: "postgres",
      pool: config.db.pool,
      logging: false,
    },
  );
}

function getSequelize() {
  if (!sequelizeInstance) {
    sequelizeInstance = createSequelizeInstance();
  }
  return sequelizeInstance;
}

async function authenticateDatabase() {
  const sequelize = getSequelize();
  await sequelize.authenticate();
  logger.info("Database connection established");
  return sequelize;
}

module.exports = {
  createSequelizeInstance,
  getSequelize,
  authenticateDatabase,
};
