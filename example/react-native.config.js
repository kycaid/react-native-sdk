const path = require('path');

// Autolinks the SDK from the repository root instead of node_modules.
module.exports = {
  dependencies: {
    '@kycaid/react-native-sdk': {
      root: path.join(__dirname, '..'),
    },
  },
};
