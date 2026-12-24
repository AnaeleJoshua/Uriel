module.exports = {
  type: "object",
  properties: {
    email: {
      type: "string",
      minLength: 5,
      maxLength: 254,
      pattern: "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$",
    },
    password: {
      type: "string",
      minLength: 1,
      maxLength: 128,
    },
  },
  required: ["email", "password"],
  additionalProperties: false,
};
