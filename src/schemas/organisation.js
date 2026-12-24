module.exports = {
  type: "object",
  properties: {
    orgName: {
      type: "string",
      minLength: 1,
      maxLength: 120,
    },
    description: {
      type: "string",
      minLength: 1,
      maxLength: 500,
    },
  },
  required: ["orgName", "description"],
  additionalProperties: false,
};
