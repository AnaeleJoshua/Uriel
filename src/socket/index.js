const { Server } = require('socket.io');
const logger = require('../config/logger');

/**
 * Initializes Socket.IO server.
 * @param {import('http').Server} httpServer
 */
async function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*', // To be restricted in production
    }
  });

  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'New socket connection');
    
    socket.on('disconnect', () => {
      logger.info({ socketId: socket.id }, 'Socket disconnected');
    });
  });

  logger.info('[Socket.IO] Server initialized');
  return io;
}

module.exports = createSocketServer;
