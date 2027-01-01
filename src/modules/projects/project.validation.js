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

const PROJECT_MEMBER_ROLES = Object.freeze(["member", "lead", "owner"]);

const projectParamsSchema = Joi.object({
  organisationId: Joi.string().trim().min(1).required(),
  projectId: Joi.string().trim().min(1).required(),
}).unknown(false);

const projectMemberParamsSchema = Joi.object({
  organisationId: Joi.string().trim().min(1).required(),
  projectId: Joi.string().trim().min(1).required(),
  userId: Joi.string().trim().min(1).required(),
}).unknown(false);

const addProjectMemberSchema = Joi.object({
  userId: Joi.string().trim().min(1).required(),
  role: Joi.string()
    .valid(...PROJECT_MEMBER_ROLES)
    .default("member"),
}).unknown(false);

const updateProjectMemberRoleSchema = Joi.object({
  role: Joi.string()
    .valid(...PROJECT_MEMBER_ROLES)
    .required(),
}).unknown(false);

module.exports = {
  PROJECT_MEMBER_ROLES,
  createProjectSchema,
  updateProjectSchema,
  organisationParamsSchema,
  projectParamsSchema,
  projectMemberParamsSchema,
  addProjectMemberSchema,
  updateProjectMemberRoleSchema,
};
