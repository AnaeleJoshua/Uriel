module.exports = {
  type: "object",
  properties: {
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
  minProperties: 1,
  additionalProperties: false,
};
