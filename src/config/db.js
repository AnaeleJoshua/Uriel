const { getSequelize } = require("./database");
const logger = require("./logger");

let authenticated = false;

const getSequelizeInstance = async () => {
  const sequelize = getSequelize();

  if (!authenticated) {
    try {
      await sequelize.authenticate();
      authenticated = true;
      logger.info("Database connection established");
    } catch (err) {
      logger.error(
        { err: { name: err.name, message: err.message } },
        "Unable to connect to the database",
      );
      throw err;
    }
  }

  return sequelize;
};

module.exports = getSequelizeInstance;
