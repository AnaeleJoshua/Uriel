const Ajv = require("ajv").default;

const ajv = new Ajv({
  allErrors: true,
  removeAdditional: false,
});

function formatErrors(errors = []) {
  return errors.map((err) => {
    const field =
      err.instancePath?.replace(/^\//, "") ||
      err.params?.missingProperty ||
      err.params?.additionalProperty ||
      "body";
    return {
      field,
      message: err.message || "Invalid value",
    };
  });
}

module.exports = {
  /**
   * Compiles the JSON schema once when middleware is registered and validates
   * incoming req.body payloads, returning HTTP 400 on failure.
   */
  verify: (schema) => {
    if (!schema) {
      throw new Error("Schema not provided");
    }

    const validate = ajv.compile(schema);

    return (req, res, next) => {
      const isValid = validate(req.body ?? {});

      if (isValid) {
        return next();
      }

      return res.status(400).json({
        status: "error",
        message: "Invalid request payload",
        errors: formatErrors(validate.errors),
      });
    };
  },
};
