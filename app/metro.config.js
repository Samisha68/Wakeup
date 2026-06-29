const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// Privy pulls in `jose`, whose package "exports" map otherwise resolves to its
// Node build (which imports Node's `zlib` and fails to bundle in React Native).
// Preferring the `browser` condition makes jose (and similar dual-build deps)
// resolve to their RN-safe builds. Order matters: react-native > browser > require.
config.resolver.unstable_enablePackageExports = true;
config.resolver.unstable_conditionNames = ["react-native", "browser", "require"];

module.exports = config;
