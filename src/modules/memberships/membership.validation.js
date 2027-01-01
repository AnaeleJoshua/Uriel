const Joi = require("joi");

const memberUserIdSchema = Joi.object({
  userId: Joi.string().trim().min(1).required(),
}).unknown(false);

const membershipParamsSchema = Joi.object({
  orgId: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  memberUserIdSchema,
  membershipParamsSchema,
};
