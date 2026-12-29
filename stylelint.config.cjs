/* eslint-disable -- require.resolve target is provided at runtime via NODE_PATH */
// require.resolve lets stylelint find the shared config inside the
// pre-commit node environment, which exposes packages through NODE_PATH.
module.exports = {
  "extends": [require.resolve("stylelint-config-standard")],
  "rules": {
    "selector-class-pattern": "^[a-z][a-z0-9_-]*$",
    "selector-id-pattern": "^[a-zA-Z][a-zA-Z0-9_-]*$"
  }
};
