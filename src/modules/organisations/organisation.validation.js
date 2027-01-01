const Joi = require("joi");

const createOrganisationSchema = Joi.object({
  orgName: Joi.string().trim().min(1).max(120).required(),
  description: Joi.string().trim().min(1).max(500).required(),
}).unknown(false);

const orgParamsSchema = Joi.object({
  orgId: Joi.string().trim().min(1).required(),
}).unknown(false);

const transferOwnershipSchema = Joi.object({
  newOwnerId: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  createOrganisationSchema,
  orgParamsSchema,
  transferOwnershipSchema,
};
