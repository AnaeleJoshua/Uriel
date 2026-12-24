# Use Node.js LTS Alpine image
FROM node:20-alpine

ENV NODE_ENV=production

# Set working directory
WORKDIR /app

# Copy package manifests and install production dependencies reproducibly
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source
COPY --chown=node:node . .

# Ensure logs directory exists and is writable by non-root user
RUN mkdir -p /app/logs && chown -R node:node /app/logs

# Run as non-root user
USER node

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-4000}/api/v1/health || exit 1

CMD ["node", "app.js"]
