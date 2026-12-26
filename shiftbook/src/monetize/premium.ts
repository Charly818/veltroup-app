/**
 * Android: "no ads" subscription via Google Play Billing (expo-iap) + AdMob start-up (UMP consent).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import {
  ErrorCode, fetchProducts, finishTransaction, getActiveSubscriptions, getAvailablePurchases, initConnection,
  purchaseErrorListener, purchaseUpdatedListener, requestPurchase, restorePurchases,
} from 'expo-iap';
import { useSyncExternalStore } from 'react';
import { Alert, AppState } from 'react-native';
import mobileAds, { AdsConsent, InterstitialAd } from 'react-native-google-mobile-ads';
import { getT } from '../store';
import { AD_UNIT_VIDEO_ANDROID, ALL_SKUS, LIFETIME, SUBS } from './config';
import { makeVideoAd } from './videoAd';

export const MONETIZED = true;
const KEY = 'shiftbook.adFree';

type State = { adFree: boolean; adsReady: boolean };
let state: State = { adFree: false, adsReady: false };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useAdFree = () => useSyncExternalStore(subscribe, () => state.adFree);
export const useAdsReady = () => useSyncExternalStore(subscribe, () => state.adsReady);

function setAdFree(v: boolean) {
  if (v === state.adFree) return;
  AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
  set({ adFree: v });
}

let lastErrAt = 0;
function showError(message?: string) {
  const now = Date.now();
  if (now - lastErrAt < 1500) return;
  lastErrAt = now;
  const t = getT();
  Alert.alert(t.subFail, message || t.tryLater);
}
const isCancel = (e: unknown) => (e as { code?: string })?.code === ErrorCode.UserCancelled;

async function refresh(): Promise<boolean | null> {
  try {
    const subs = await getActiveSubscriptions(SUBS);
    // one-time purchase (also a redeemed Play promo code): owned, not pending; acknowledge it if needed
    // a failed lookup must not take "forever" away: it falls to the catch below and the saved state stays
    const owned = ((await getAvailablePurchases()) ?? []) as any[];
    const life = owned.find(x => x.productId === LIFETIME && x.purchaseState !== 'pending');
    if (life?.isAcknowledgedAndroid === false) finishTransaction({ purchase: life, isConsumable: false }).catch(() => {});
    const active = !!life || subs.some(s => s.isActive && SUBS.includes(s.productId));
    setAdFree(active);
    return active;
  } catch {
    return null;
  }
}

let connected: Promise<boolean> | null = null;
function connect() {
  connected ??= initConnection().catch(() => { connected = null; return false; });
  return connected;
}

const videoAd = makeVideoAd({
  create: () => (AD_UNIT_VIDEO_ANDROID && !state.adFree
    ? InterstitialAd.createForAdRequest(AD_UNIT_VIDEO_ANDROID, { requestNonPersonalizedAdsOnly: true }) : null),
  allowed: () => !state.adFree && AppState.currentState === 'active',
  readLast: () => AsyncStorage.getItem('shiftbook.videoAdAt'),
  writeLast: v => AsyncStorage.setItem('shiftbook.videoAdAt', v),
});
/** Natural pause: a shift or an operation was saved, the timer was finished. */
export const adPause = () => videoAd.pause();

let adsStarted = false;
async function initAds() {
  if (adsStarted) return;
  adsStarted = true;
  try { await AdsConsent.gatherConsent(); } catch {}
  try { await mobileAds().initialize(); set({ adsReady: true }); videoAd.start(); } catch {}
}

let started = false;
export async function initMonetization() {
  if (started) return;
  started = true;
  const cached = await AsyncStorage.getItem(KEY).catch(() => null);
  if (cached === '1') set({ adFree: true });

  purchaseUpdatedListener(async purchase => {
    if (!ALL_SKUS.includes(purchase.productId)) return;
    if (purchase.purchaseState === 'pending') return;
    try { await finishTransaction({ purchase, isConsumable: false }); } catch {}
    const was = state.adFree;
    setAdFree(true);
    if (!was) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const t = getT();
      Alert.alert(t.thanks, t.adsOff);
    }
  });
  purchaseErrorListener(e => { if (!isCancel(e)) showError(e.message); });

  if (await connect()) await refresh();
  if (!state.adFree) initAds();
}

export type Prices = Record<string, string>;
const offers: Record<string, string> = {};

export async function loadProducts(): Promise<Prices> {
  try {
    if (!(await connect())) return {};
    const list = await fetchProducts({ skus: SUBS, type: 'subs' });
    const out: Prices = {};
    try {
      const life = await fetchProducts({ skus: [LIFETIME], type: 'in-app' });
      for (const p of (life ?? []) as any[]) if (p.displayPrice) out[p.id] = p.displayPrice;
    } catch {}
    for (const p of (list ?? []) as any[]) {
      const offer = (p.subscriptionOffers ?? [])[0];
      if (offer?.offerTokenAndroid) offers[p.id] = offer.offerTokenAndroid;
      out[p.id] = offer?.displayPrice || p.displayPrice;
    }
    return out;
  } catch {
    return {};
  }
}

export async function buy(sku: string) {
  try {
    if (!(await connect())) { showError(getT().storeNA); return; }
    if (sku === LIFETIME) {
      await requestPurchase({ type: 'in-app', request: { google: { skus: [sku] } } } as any);
      return;
    }
    const offerToken = offers[sku];
    await requestPurchase({
      type: 'subs',
      request: { google: { skus: [sku], ...(offerToken ? { subscriptionOffers: [{ sku, offerToken }] } : {}) } },
    } as any);
  } catch (e) {
    if (!isCancel(e)) showError((e as Error)?.message);
  }
}

export async function restore() {
  try { if (await connect()) await restorePurchases(); } catch {}
  await refresh();
}
