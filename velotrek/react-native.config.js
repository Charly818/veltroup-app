// react-native-maps лише на iOS (Apple Maps), MapLibre лише на Android (OpenFreeMap, без ключа).
module.exports = {
  dependencies: {
    'react-native-maps': { platforms: { android: null } },
    '@maplibre/maplibre-react-native': { platforms: { ios: null } },
  },
};
