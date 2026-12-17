// Ads are Android-only in VeltroUp; keep the AdMob SDK out of the iOS build.
module.exports = {
  dependencies: {
    'react-native-google-mobile-ads': { platforms: { ios: null } },
  },
};
