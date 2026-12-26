// Android-only monetization: AdMob ads + Shiftbook Pro (Google Play).
// AdMob pub-3354814507685952, app "Shiftbook Android", unit "Banner Android". Google test unit in dev builds.
export const AD_UNIT_BANNER_ANDROID = __DEV__ ? 'ca-app-pub-3940256099942544/9214589741' : 'ca-app-pub-3354814507685952/3004369919';
// Full-screen video ad, no reward. Test builds (EXPO_PUBLIC_TEST_ADS=1) use Google's test unit; empty = off.
export const TEST_BUILD = __DEV__ || process.env.EXPO_PUBLIC_TEST_ADS === '1';
export const AD_UNIT_VIDEO_ANDROID = TEST_BUILD ? 'ca-app-pub-3940256099942544/8691691433' : 'ca-app-pub-3354814507685952/3811212793';
// Shiftbook Pro. The ids say "noads" because Pro grew out of that purchase; ids can't be renamed in Google Play.
export const SUB_MONTHLY = 'com.ch4r1y.shiftbook.noads.monthly';
export const SUB_YEARLY = 'com.ch4r1y.shiftbook.noads.yearly';
export const SUBS = [SUB_MONTHLY, SUB_YEARLY];
/** one-time "Pro forever" (in-app, non-consumable; can be gifted with Play promo codes) */
export const LIFETIME = 'com.ch4r1y.shiftbook.noads.lifetime';
export const ALL_SKUS = [...SUBS, LIFETIME];
export const PRIVACY_URL = 'https://charly818.github.io/veltroup/shiftbook/privacy.html';
