const config = require("../../config");

const credentials = (req, res, next) => {
  const origin = req.headers.origin;
  if (config.cors.origin.includes(origin)) {
    res.header("Access-Control-Allow-Credentials", true);
  }
  next();
};

module.exports = credentials;
