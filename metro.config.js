const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Evita crash del watcher con bins opcionales de ngrok (túnel)
config.resolver.blockList = [
  /node_modules\/@expo\/ngrok-bin-[^/]+$/,
];

module.exports = config;
