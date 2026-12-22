const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const root = path.resolve(__dirname, '..');
const modules = path.join(__dirname, 'node_modules');

// The app runs the SDK from the repository sources. The peer dependencies must come from the app,
// otherwise the bundle gets a second copy of React installed for the SDK's own tests.
const peers = Object.keys(require('../package.json').peerDependencies);
const escape = (value) => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

const config = {
  watchFolders: [root],
  resolver: {
    blockList: peers.map((name) => new RegExp(`^${escape(path.join(root, 'node_modules', name))}\\/.*$`)),
    extraNodeModules: {
      ...Object.fromEntries(peers.map((name) => [name, path.join(modules, name)])),
      '@kycaid/react-native-sdk': path.join(root, 'src'),
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
