const Joi = require("joi");

const memberUserIdSchema = Joi.object({
  userId: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  memberUserIdSchema,
};
