const { ValidationError } = require("../errors");

/**
 * Validates `req[source]` against a Joi schema and forwards a ValidationError
 * on failure. Replaces `req[source]` with the sanitized/coerced value on success.
 */
function validate(schema, source = "body") {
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
      return next(new ValidationError("Validation failed", details));
    }

    req[source] = value;
    return next();
  };
}

module.exports = validate;
