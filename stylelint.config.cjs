// Resolve the shared config through require.resolve so it is found via
// NODE_PATH when running inside the pre-commit node environment.
module.exports = {
  extends: [require.resolve("stylelint-config-standard")],
  rules: {
    "selector-class-pattern": null,
    "selector-id-pattern": null,
  },
};
