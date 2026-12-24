const http = require('http');
const createApp = require('./app');
const { initDatabase } = require('./infrastructure/database/models');
const createSocketServer = require('./socket');
const registerAllListeners = require('./shared/events/eventRegistry');
const config = require('./config');
const logger = require('./config/logger');

/**
 * Server bootstrap function.
 */
async function startServer() {
  try {
    // 1. Initialize Database
    const { sequelize } = await initDatabase();
    logger.info('Database connection established');

    // 2. Initialize Event Listeners
    registerAllListeners();

    // 3. Create Express App
    const app = createApp();

    // 4. Module Registration (to be expanded)
    // Example: app.use('/api/v1/users', require('./modules/users')().router);

    // 5. Global Error Handler (Must be after routes)
    const errorHandler = require('./shared/middleware/errorHandler');
    app.use(errorHandler);

    // 6. Start HTTP + Socket.IO Server
    const httpServer = http.createServer(app);
    const io = await createSocketServer(httpServer);

    // Make io available globally if needed via app.locals
    app.locals.io = io;

    httpServer.listen(config.port, () => {
      logger.info(`Uriel Server running in ${config.nodeEnv} mode on port ${config.port}`);
    });

  } catch (err) {
    logger.error({ err }, 'Fatal error during server startup');
    process.exit(1);
  }
}

startServer();
