const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const correlationId = require('./shared/middleware/correlationId');
const requestLogger = require('./shared/middleware/requestLogger');
const { apiLimiter } = require('./shared/middleware/rateLimiter');
const config = require('./config');

/**
 * Express application factory.
 * Configures middleware stack and global routes.
 */
function createApp() {
  const app = express();

  // Security
  app.use(helmet());
  app.use(cors(config.cors));
  app.options('*', cors(config.cors));

  // Parsing
  app.use(express.json({ limit: '50kb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Observability
  app.use(correlationId);
  app.use(requestLogger);

  // Rate limiting
  app.use('/api/', apiLimiter);

  // Health check
  app.get('/api/v1/health', (req, res) => res.json({ 
    status: 'ok', 
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  }));

  return app;
}

module.exports = createApp;