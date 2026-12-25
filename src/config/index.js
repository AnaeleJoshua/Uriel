require("dotenv").config();

const config = {
  port: parseInt(process.env.PORT, 10) || 4000,
  nodeEnv: process.env.NODE_ENV || "development",
  logLevel: process.env.LOG_LEVEL || "info",
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:4000",

  db: {
    host: process.env.DB_HOST || "127.0.0.1",
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    name: process.env.DATABASE_NAME,
    username: process.env.DB_USERNAME || process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    url: process.env.DATABASE_URL,
    pool: { min: 0, max: 20, idle: 10000, acquire: 30000 },
  },

  redis: {
    url: process.env.REDIS_URL || "redis://localhost:6379",
  },

  jwt: {
    accessSecret: process.env.ACCESS_TOKEN_SECRET,
    accessExpiration: process.env.JWT_ACCESS_EXPIRATION || "15m",
    refreshSecret: process.env.REFRESH_TOKEN_SECRET,
    refreshExpiration:
      process.env.REFRESH_TOKEN_EXPIRATION ||
      process.env.JWT_REFRESH_EXPIRATION ||
      "7d",
  },

  cors: {
    origin: process.env.CORS_ORIGINS
      ? process.env.CORS_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean)
      : ["http://localhost:3000", "http://localhost:4000"],
    credentials: true,
  },

  email: {
    provider: process.env.EMAIL_PROVIDER || null,
    from: process.env.EMAIL_FROM || "noreply@uriel.app",
    sendgridKey: process.env.SENDGRID_API_KEY || null,
    smtp: {
      host: process.env.SMTP_HOST || null,
      port: parseInt(process.env.SMTP_PORT, 10) || 587,
      secure: process.env.SMTP_SECURE === "true",
      user: process.env.SMTP_USER || null,
      pass: process.env.SMTP_PASS || null,
    },
  },

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || process.env.CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
};

function validateConfig(env = process.env) {
  const missing = [];
  const nodeEnv = env.NODE_ENV || "development";

  if (!env.ACCESS_TOKEN_SECRET) missing.push("ACCESS_TOKEN_SECRET");
  if (!env.REFRESH_TOKEN_SECRET) missing.push("REFRESH_TOKEN_SECRET");

  if (nodeEnv === "production") {
    if (!env.DATABASE_URL) missing.push("DATABASE_URL");
  }

  return {
    valid: missing.length === 0,
    missing,
  };
}

config.validateConfig = validateConfig;

module.exports = config;
