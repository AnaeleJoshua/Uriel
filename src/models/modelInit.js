const { authenticateDatabase } = require("../config/database");
const db = require("../../models");

let initPromise = null;

const initializeDB = async () => {
  if (!initPromise) {
    initPromise = (async () => {
      await authenticateDatabase();
      return { sequelize: db.sequelize, models: db };
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
};

// Keep default export as a Promise for backwards compatibility with `await dbInitialization`
const dbInitialization = initializeDB();
dbInitialization.initializeDB = initializeDB;
dbInitialization.getModels = () => db;

module.exports = dbInitialization;
