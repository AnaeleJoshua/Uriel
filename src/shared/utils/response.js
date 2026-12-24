/**
 * Standardized response builder.
 * Ensures all API responses follow the same shape.
 */
const response = {
  success(res, data, statusCode = 200, meta = null) {
    const body = { status: 'success', data };
    if (meta) body.meta = meta;
    return res.status(statusCode).json(body);
  },

  created(res, data) {
    return res.status(201).json({ status: 'success', data });
  },

  noContent(res) {
    return res.status(204).send();
  },

  error(res, message, statusCode = 500, details = null) {
    const body = { status: 'error', message };
    if (details) body.details = details;
    return res.status(statusCode).json(body);
  },
};

module.exports = response;
