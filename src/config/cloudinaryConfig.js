const { v2: cloudinary } = require("cloudinary");
const config = require("./index");

cloudinary.config({
  cloud_name: config.cloudinary.cloudName || process.env.CLOUD_NAME,
  api_key: config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
  secure: true,
});

module.exports = cloudinary;
