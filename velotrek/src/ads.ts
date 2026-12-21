/**
 * Реклама: усі ідентифікатори в одному місці + запуск (згода UMP → ATT → ініціалізація AdMob).
 */
import { requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { useSyncExternalStore } from 'react';
import mobileAds, { AdsConsent, TestIds } from 'react-native-google-mobile-ads';

// AdMob pub-5635871205239245, блок «Velotrek banner». У розробці — тестовий банер Google.
export const AD_UNIT_BANNER_IOS = __DEV__ ? TestIds.ADAPTIVE_BANNER : 'ca-app-pub-5635871205239245/5986618873';
// AdMob pub-3354814507685952, застосунок «Velotrek Android», блок «Banner Android». У розробці — тестовий банер Google.
export const AD_UNIT_BANNER_ANDROID = __DEV__ ? TestIds.ADAPTIVE_BANNER : 'ca-app-pub-3354814507685952/8354412288';

// Ідентифікатори підписок (App Store Connect / Google Play Console).
export const SUB_MONTHLY = 'com.ch4r1y.velotrek.noads.monthly';
export const SUB_YEARLY = 'com.ch4r1y.velotrek.noads.yearly';
export const SUBS = [SUB_MONTHLY, SUB_YEARLY];
/** Google Play only: one-time «Без реклами назавжди» (non-consumable, also granted by promo codes). */
export const LIFETIME = 'com.ch4r1y.velotrek.noads.lifetime';

type AdsState = { ready: boolean; personalized: boolean };
let state: AdsState = { ready: false, personalized: false };
const listeners = new Set<() => void>();
const set = (s: Partial<AdsState>) => { state = { ...state, ...s }; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useAds = () => useSyncExternalStore(subscribe, () => state);

let started = false;
/** Викликати один раз після першого рендера. Нічого не блокує, помилки ігноруються. */
export async function initAds() {
  if (started) return;
  started = true;
  try { await AdsConsent.gatherConsent(); } catch {}
  let granted = false;
  try { granted = (await requestTrackingPermissionsAsync()).granted; } catch {}
  try {
    await mobileAds().initialize();
    set({ ready: true, personalized: granted });
  } catch {}
}
