// Tips are App Store purchases; the Android APK has no tips (the button row is hidden).
export const SKUS = [];
export function startTips() { return () => {}; }
export async function loadPrices() { return []; }
export async function buyTip() { throw new Error('Tips are not available on Android'); }
