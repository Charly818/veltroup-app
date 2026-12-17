// Ads + Google Play Billing are Android-only in Shiftbook; keep them out of the iOS build.
module.exports = {
  dependencies: {
    'react-native-google-mobile-ads': { platforms: { ios: null } },
    'expo-iap': { platforms: { ios: null } },
  },
};
