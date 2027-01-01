const Joi = require("joi");

const registerSchema = Joi.object({
  firstName: Joi.string().trim().min(1).max(100).required(),
  lastName: Joi.string().trim().min(1).max(100).required(),
  email: Joi.string().trim().email().max(255).required(),
  password: Joi.string().min(8).max(128).required(),
  phone: Joi.string().trim().min(5).max(30).optional().allow(null, ""),
}).unknown(false);

const loginSchema = Joi.object({
  email: Joi.string().trim().email().max(255).required(),
  password: Joi.string().min(1).max(128).required(),
}).unknown(false);

const resetPasswordRequestSchema = Joi.object({
  email: Joi.string().trim().email().max(255).required(),
}).unknown(false);

const confirmPasswordResetSchema = Joi.object({
  token: Joi.string().trim().min(1).required(),
  password: Joi.string().min(8).max(128).required(),
}).unknown(false);

const confirmEmailQuerySchema = Joi.object({
  token: Joi.string().trim().min(1).required(),
}).unknown(false);

const sessionParamsSchema = Joi.object({
  sessionId: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  registerSchema,
  loginSchema,
  resetPasswordRequestSchema,
  confirmPasswordResetSchema,
  confirmEmailQuerySchema,
  sessionParamsSchema,
};
