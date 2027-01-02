// VeltroUp shows ads on Android only. The AdMob config plugin also writes its keys into the iOS
// Info.plist, so keep the iOS side of the config exactly as it was before the plugin ran.
const withAds = require('react-native-google-mobile-ads/app.plugin.js').default;

module.exports = (config, props) => {
  const ios = { ...config.mods?.ios };
  const out = withAds(config, props);
  return { ...out, mods: { ...out.mods, ios } };
};
