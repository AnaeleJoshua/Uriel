const Joi = require("joi");

const createProjectSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  description: Joi.string().trim().max(2000).allow("", null).optional(),
}).unknown(false);

const updateProjectSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).optional(),
  description: Joi.string().trim().max(2000).allow("", null).optional(),
})
  .min(1)
  .unknown(false);

const organisationParamsSchema = Joi.object({
  organisationId: Joi.string().trim().min(1).required(),
}).unknown(false);

const projectParamsSchema = Joi.object({
  organisationId: Joi.string().trim().min(1).required(),
  projectId: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  createProjectSchema,
  updateProjectSchema,
  organisationParamsSchema,
  projectParamsSchema,
};
