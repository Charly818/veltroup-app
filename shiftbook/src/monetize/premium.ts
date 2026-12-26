/**
 * Android: Shiftbook Pro via Google Play Billing (expo-iap) + AdMob start-up (UMP consent).
 * Pro uses the products of the former "no ads" purchase, so everyone who has one of them has Pro.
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
import { AD_UNIT_VIDEO_ANDROID, ALL_SKUS, LIFETIME, SUBS, TEST_BUILD } from './config';
import { Price, subPrice } from './offers';
import { makeVideoAd } from './videoAd';

export const MONETIZED = true;
const KEY = 'shiftbook.adFree'; // the old name: buyers of "no ads" keep their saved state
const RECHECK_MS = 60_000;

type State = { pro: boolean; adsReady: boolean; paywall: boolean };
let state: State = { pro: false, adsReady: false, paywall: false };
const listeners = new Set<() => void>();
const set = (s: Partial<State>) => { state = { ...state, ...s }; listeners.forEach(l => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const usePro = () => useSyncExternalStore(subscribe, () => state.pro);
export const isPro = () => state.pro;
export const usePaywall = () => useSyncExternalStore(subscribe, () => state.paywall);
export const openPaywall = () => set({ paywall: true });
export const closePaywall = () => set({ paywall: false });
export const useAdsReady = () => useSyncExternalStore(subscribe, () => state.adsReady);

function setPro(v: boolean) {
  if (v === state.pro) return;
  AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
  set({ pro: v });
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

let checkedAt = 0;
let forced = false;
/** Test builds only: shiftbook://test-pro switches Pro on and off, the emulator has no Google Play. */
export const toggleTestPro = () => { if (TEST_BUILD) { forced = true; setPro(!state.pro); } };

async function refresh(): Promise<boolean | null> {
  if (forced) return state.pro;
  checkedAt = Date.now();
  try {
    const subs = await getActiveSubscriptions(SUBS);
    // one-time purchase (also a redeemed Play promo code): owned, not pending; acknowledge it if needed
    // a failed lookup must not take "forever" away: it falls to the catch below and the saved state stays
    const owned = ((await getAvailablePurchases()) ?? []) as any[];
    const life = owned.find(x => x.productId === LIFETIME && x.purchaseState !== 'pending');
    if (life?.isAcknowledgedAndroid === false) finishTransaction({ purchase: life, isConsumable: false }).catch(() => {});
    const active = !!life || subs.some(s => s.isActive && SUBS.includes(s.productId));
    setPro(active);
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
  create: () => (AD_UNIT_VIDEO_ANDROID && !state.pro
    ? InterstitialAd.createForAdRequest(AD_UNIT_VIDEO_ANDROID, { requestNonPersonalizedAdsOnly: true }) : null),
  allowed: () => !state.pro && AppState.currentState === 'active',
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

/** The saved state, read before the journal opens so that a buyer never sees locked features at start. */
export async function loadPro() {
  if (await AsyncStorage.getItem(KEY).catch(() => null) === '1') set({ pro: true });
}

let started = false;
export async function initMonetization() {
  if (started) return;
  started = true;

  purchaseUpdatedListener(async purchase => {
    if (!ALL_SKUS.includes(purchase.productId)) return;
    if (purchase.purchaseState === 'pending') return;
    try { await finishTransaction({ purchase, isConsumable: false }); } catch {}
    const was = state.pro;
    checkedAt = Date.now();
    setPro(true);
    if (!was) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const t = getT();
      Alert.alert(t.thanks, t.proOn);
    }
  });
  purchaseErrorListener(e => { if (!isCancel(e)) showError(e.message); });

  const check = async () => {
    if (await connect()) await refresh();
    if (!state.pro) initAds();
  };
  // a promo code redeemed in Google Play, or a subscription that ended while the app stayed in memory
  AppState.addEventListener('change', s => { if (s === 'active' && Date.now() - checkedAt > RECHECK_MS) check(); });
  await check();
}

export type Prices = Record<string, Price>;
const offers: Record<string, string> = {};

export async function loadProducts(): Promise<Prices> {
  try {
    if (!(await connect())) return {};
    const list = await fetchProducts({ skus: SUBS, type: 'subs' });
    const out: Prices = {};
    try {
      const life = await fetchProducts({ skus: [LIFETIME], type: 'in-app' });
      for (const p of (life ?? []) as any[]) if (p.displayPrice) out[p.id] = { price: p.displayPrice };
    } catch {}
    for (const p of (list ?? []) as any[]) {
      const { token, ...price } = subPrice(p);
      if (token) offers[p.id] = token; else delete offers[p.id];
      if (price.price) out[p.id] = price;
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
