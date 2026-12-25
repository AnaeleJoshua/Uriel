const Joi = require("joi");
const { TASK_STATUS_VALUES } = require("./task.constants");

const createTaskSchema = Joi.object({
  title: Joi.string().trim().min(1).max(200).required(),
  description: Joi.string().trim().max(5000).allow("", null).optional(),
  status: Joi.string()
    .valid(...TASK_STATUS_VALUES)
    .optional(),
  dueDate: Joi.date().iso().allow(null).optional(),
}).unknown(false);

const updateTaskSchema = Joi.object({
  title: Joi.string().trim().min(1).max(200).optional(),
  description: Joi.string().trim().max(5000).allow("", null).optional(),
  status: Joi.string()
    .valid(...TASK_STATUS_VALUES)
    .optional(),
  dueDate: Joi.date().iso().allow(null).optional(),
})
  .min(1)
  .unknown(false);

const updateTaskStatusSchema = Joi.object({
  status: Joi.string()
    .valid(...TASK_STATUS_VALUES)
    .required(),
}).unknown(false);

const assignTaskSchema = Joi.object({
  userId: Joi.string().trim().min(1).required(),
}).unknown(false);

const taskQuerySchema = Joi.object({
  status: Joi.string()
    .valid(...TASK_STATUS_VALUES)
    .optional(),
}).unknown(false);

const taskParamsSchema = Joi.object({
  taskId: Joi.string().trim().min(1).required(),
}).unknown(false);

const projectTaskParamsSchema = Joi.object({
  projectId: Joi.string().trim().min(1).required(),
}).unknown(false);

module.exports = {
  createTaskSchema,
  updateTaskSchema,
  updateTaskStatusSchema,
  assignTaskSchema,
  taskQuerySchema,
  taskParamsSchema,
  projectTaskParamsSchema,
};
