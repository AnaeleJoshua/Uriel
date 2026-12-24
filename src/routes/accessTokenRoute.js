const router = require("express").Router();

// Controller Imports
const accessToken = require("../auth/refreshController");

router.post("/", accessToken);

module.exports = router;
