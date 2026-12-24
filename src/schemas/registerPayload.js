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
      minLength: 8,
      maxLength: 128,
    },
    firstName: {
      type: "string",
      minLength: 1,
      maxLength: 100,
    },
    lastName: {
      type: "string",
      minLength: 1,
      maxLength: 100,
    },
    phone: {
      type: "string",
      minLength: 5,
      maxLength: 30,
    },
  },
  required: ["email", "password", "firstName", "lastName"],
  additionalProperties: false,
};
