/**
 * Підписка «без реклами»: місячна або річна. Лише прибирає рекламу, функції не обмежує.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import {
  ErrorCode, fetchProducts, finishTransaction, getActiveSubscriptions, getAvailablePurchases, initConnection,
  purchaseErrorListener, purchaseUpdatedListener, requestPurchase, restorePurchases,
} from 'expo-iap';
import { useSyncExternalStore } from 'react';
import { Alert, Platform } from 'react-native';
import { LIFETIME, SUBS } from './ads';

const ANDROID = Platform.OS === 'android';
const ALL = ANDROID ? [...SUBS, LIFETIME] : SUBS;

const KEY = 'velotrek.adFree';

let adFree = false;
const listeners = new Set<() => void>();
function setAdFree(v: boolean) {
  if (v === adFree) return;
  adFree = v;
  AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
  listeners.forEach(l => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useAdFree = () => useSyncExternalStore(subscribe, () => adFree);
export const isAdFree = () => adFree;

/** Кешоване значення з AsyncStorage (щоб не блимати рекламою на старті). */
export const premiumCached: Promise<boolean> = AsyncStorage.getItem(KEY)
  .then(v => { if (v === '1') { adFree = true; listeners.forEach(l => l()); } return adFree; })
  .catch(() => false);

let lastErrAt = 0;
function showError(message?: string) {
  const now = Date.now();
  if (now - lastErrAt < 1500) return;
  lastErrAt = now;
  Alert.alert('Не вдалося оформити покупку', message || 'Спробуй ще раз пізніше.');
}
const isCancel = (e: unknown) => (e as { code?: string })?.code === ErrorCode.UserCancelled;

/** Перевіряє активні підписки в магазині. Повертає null, якщо магазин недоступний. */
async function refresh(): Promise<boolean | null> {
  try {
    const subs = await getActiveSubscriptions(SUBS);
    let life = false;
    if (ANDROID) {
      const owned = ((await getAvailablePurchases()) ?? []) as any[];
      const paid = owned.filter(x => ALL.includes(x.productId) && x.purchaseState !== 'pending');
      // непідтверджену покупку Google скасовує через 3 дні
      for (const p of paid) {
        if (p.isAcknowledgedAndroid === false) finishTransaction({ purchase: p, isConsumable: false }).catch(() => {});
      }
      life = paid.some(x => x.productId === LIFETIME);
    }
    const active = life || subs.some(s => s.isActive && SUBS.includes(s.productId));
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

let started = false;
export async function initPremium() {
  if (started) return;
  started = true;
  await premiumCached;

  purchaseUpdatedListener(async purchase => {
    if (!ALL.includes(purchase.productId)) return;
    // «Попросити купити» / очікує підтвердження — ще не оплачено, не завершуємо
    if (purchase.purchaseState === 'pending') return;
    try { await finishTransaction({ purchase, isConsumable: false }); } catch {}
    const was = adFree;
    setAdFree(true);
    if (!was) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert('Дякуємо!', 'Рекламу вимкнено.');
    }
  });
  purchaseErrorListener(e => {
    if (isCancel(e)) return;
    showError(e.message);
  });

  if (await connect()) await refresh();
}

export type Prices = Record<string, string>;

/** Ціни підписок з магазину (sku → displayPrice). Порожньо, якщо не вдалося. */
const offers: Record<string, string> = {};

export async function loadProducts(): Promise<Prices> {
  try {
    if (!(await connect())) return {};
    const list = await fetchProducts({ skus: SUBS, type: 'subs' });
    const out: Prices = {};
    if (ANDROID) {
      try {
        const life = await fetchProducts({ skus: [LIFETIME], type: 'in-app' });
        for (const p of (life ?? []) as any[]) out[p.id] = p.displayPrice;
      } catch {}
    }
    for (const p of (list ?? []) as any[]) {
      const offer = (p.subscriptionOffers ?? [])[0];
      if (offer?.offerTokenAndroid) offers[p.id] = offer.offerTokenAndroid;
      out[p.id] = (Platform.OS === 'android' && offer?.displayPrice) || p.displayPrice;
    }
    return out;
  } catch {
    return {};
  }
}

export async function buy(sku: string) {
  try {
    if (!(await connect())) { showError('Магазин недоступний.'); return; }
    if (sku === LIFETIME) {
      await requestPurchase({ type: 'in-app', request: { google: { skus: [sku] } } } as any);
      return;
    }
    const offerToken = offers[sku];
    await requestPurchase({
      type: 'subs',
      request: { apple: { sku }, google: { skus: [sku], ...(offerToken ? { subscriptionOffers: [{ sku, offerToken }] } : {}) } },
    } as any);
  } catch (e) {
    if (!isCancel(e)) showError((e as Error)?.message);
  }
}

export async function restore() {
  try {
    if (await connect()) await restorePurchases();
  } catch {}
  const active = await refresh();
  if (active) Alert.alert('Готово', 'Покупку відновлено, реклами більше не буде.');
  else if (active === false) Alert.alert('Покупок не знайдено', `У цьому акаунті ${ANDROID ? 'Google' : 'Apple'} немає активної покупки «Без реклами».`);
  else Alert.alert('Магазин недоступний', 'Спробуй пізніше.');
}
