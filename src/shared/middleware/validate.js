const { ValidationError } = require("../errors");

/**
 * Validates `req[source]` against a Joi schema and forwards a ValidationError
 * on failure. Replaces `req[source]` with the sanitized/coerced value on success.
 */
function validate(schema, source = "body", statusCode = 422) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const details = error.details.map((d) => ({
        field: d.path.join("."),
        message: d.message,
      }));
      const validationErr = new ValidationError("Validation failed", details);
      validationErr.statusCode = statusCode;
      return next(validationErr);
    }

    req[source] = value;
    return next();
  };
}

module.exports = validate;
