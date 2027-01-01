const Joi = require("joi");

const updateUserSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(100),
  lastName: Joi.string().trim().min(1).max(100),
  phone: Joi.string().trim().min(5).max(30),
})
  .min(1)
  .unknown(false);

const userParamsSchema = Joi.object({
  id: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  updateUserSchema,
  userParamsSchema,
};
