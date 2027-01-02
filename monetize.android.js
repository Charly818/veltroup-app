// Android only: AdMob banner under the web UI + "no ads" subscription via Google Play Billing.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ErrorCode, fetchProducts, finishTransaction, getActiveSubscriptions, getAvailablePurchases, initConnection,
  purchaseErrorListener, purchaseUpdatedListener, requestPurchase, restorePurchases,
} from 'expo-iap';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, AppState, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import mobileAds, { AdsConsent, BannerAd, BannerAdSize, InterstitialAd, TestIds } from 'react-native-google-mobile-ads';
import { makeVideoAd } from './videoAd';

export const MONETIZED = true;
// AdMob pub-3354814507685952, app "VeltroUp Android", unit "Banner Android". Google test unit in dev builds.
const AD_UNIT = __DEV__ ? 'ca-app-pub-3940256099942544/9214589741' : 'ca-app-pub-3354814507685952/5760038534';
// Full-screen video ad, no reward. Test builds (EXPO_PUBLIC_TEST_ADS=1) use Google's test unit; empty = off.
const TEST_ADS = __DEV__ || process.env.EXPO_PUBLIC_TEST_ADS === '1';
const VIDEO_UNIT = TEST_ADS ? TestIds.INTERSTITIAL_VIDEO : 'ca-app-pub-3354814507685952/4662782544';
const SUB_MONTHLY = 'com.veltroup.tracker.noads.monthly';
const SUB_YEARLY = 'com.veltroup.tracker.noads.yearly';
const SUBS = [SUB_MONTHLY, SUB_YEARLY];
// One-time "No ads forever" (non-consumable). Also what Play promo codes grant.
const LIFETIME = 'com.veltroup.tracker.noads.lifetime';
const ALL = [...SUBS, LIFETIME];
const PRIVACY = 'https://charly818.github.io/veltroup/privacy.html';
const KEY = 'veltroup.adFree';

const loc = (() => { try { return Intl.DateTimeFormat().resolvedOptions().locale || ''; } catch { return ''; } })();
const UK = /^(uk|ru|be)/i.test(loc);
const T = UK ? {
  remove: 'Прибрати рекламу', title: 'VeltroUp без реклами', sub: 'Підписка лише прибирає рекламу. Усі функції й так безкоштовні.',
  monthly: 'Щомісяця', yearly: 'Щороку', lifetime: 'Назавжди', once: 'один раз', forever: 'Без підписки', pm: '/ міс', py: '/ рік', better: 'Вигідніше', buy: 'Підписатися', buyOnce: 'Купити', restore: 'Відновити покупки',
  na: 'Ціни недоступні, спробуй пізніше', none: 'Активних покупок не знайдено.', store: 'Магазин недоступний.', fail: 'Не вдалося оформити підписку', later: 'Спробуй ще раз пізніше.',
  thanks: 'Дякуємо!', off: 'Рекламу вимкнено.', legal: 'Підписка продовжується автоматично, поки ти її не скасуєш у Google Play → Платежі й підписки.',
  privacy: 'Політика конфіденційності', close: 'Закрити',
} : {
  remove: 'Remove ads', title: 'VeltroUp without ads', sub: 'The subscription only removes ads. All features are free anyway.',
  monthly: 'Monthly', yearly: 'Yearly', lifetime: 'Forever', once: 'once', forever: 'No subscription', pm: '/ mo', py: '/ yr', better: 'Best value', buy: 'Subscribe', buyOnce: 'Buy', restore: 'Restore purchases',
  na: 'Prices unavailable, try again later', none: 'No active purchases found.', store: 'Store unavailable.', fail: 'Could not subscribe', later: 'Please try again later.',
  thanks: 'Thank you!', off: 'Ads are turned off.', legal: 'The subscription renews automatically until you cancel it in Google Play → Payments & subscriptions.',
  privacy: 'Privacy policy', close: 'Close',
};

let state = { adFree: false, adsReady: false };
const listeners = new Set();
const set = (s) => { state = { ...state, ...s }; listeners.forEach((l) => l()); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const useMon = () => useSyncExternalStore(subscribe, () => state);
function setAdFree(v) {
  if (v === state.adFree) return;
  AsyncStorage.setItem(KEY, v ? '1' : '0').catch(() => {});
  set({ adFree: v });
}
let lastErr = 0;
function showError(m) {
  const now = Date.now();
  if (now - lastErr < 1500) return;
  lastErr = now;
  Alert.alert(T.fail, m || T.later);
}
const isCancel = (e) => e?.code === ErrorCode.UserCancelled;

let connected = null;
const connect = () => (connected ??= initConnection().catch(() => { connected = null; return false; }));
// Returns false when Google Play did not answer; the last known state then stays,
// so a Play or network hiccup never brings ads back for someone who paid.
async function refresh() {
  try {
    const [subs, owned] = await Promise.all([
      getActiveSubscriptions(SUBS).catch(() => null),
      getAvailablePurchases().catch(() => null),
    ]);
    const life = (owned ?? []).find((p) => p.productId === LIFETIME && p.purchaseState !== 'pending');
    if (life && life.isAcknowledgedAndroid === false) finishTransaction({ purchase: life, isConsumable: false }).catch(() => {});
    const active = !!life || (subs ?? []).some((s) => s.isActive && SUBS.includes(s.productId));
    if (!active && (!subs || !owned)) return false;
    setAdFree(active);
    return true;
  } catch { return false; }
}
const videoAd = makeVideoAd({
  create: () => (VIDEO_UNIT && !state.adFree ? InterstitialAd.createForAdRequest(VIDEO_UNIT, { requestNonPersonalizedAdsOnly: true }) : null),
  allowed: () => !state.adFree && AppState.currentState === 'active',
  readLast: () => AsyncStorage.getItem('veltroup.videoAdAt'),
  writeLast: (v) => AsyncStorage.setItem('veltroup.videoAdAt', v),
});
/** The page reports a natural pause (weight or record saved, day card closed). */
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
  if ((await AsyncStorage.getItem(KEY).catch(() => null)) === '1') set({ adFree: true });
  purchaseUpdatedListener(async (p) => {
    if (!ALL.includes(p.productId) || p.purchaseState === 'pending') return;
    try { await finishTransaction({ purchase: p, isConsumable: false }); } catch {}
    const was = state.adFree;
    setAdFree(true);
    if (!was) Alert.alert(T.thanks, T.off);
  });
  purchaseErrorListener((e) => { if (!isCancel(e)) showError(e.message); });
  if (await connect()) await refresh();
  if (!state.adFree) initAds();
}

const offers = {};
async function loadProducts() {
  try {
    if (!(await connect())) return {};
    const list = await fetchProducts({ skus: SUBS, type: 'subs' });
    const out = {};
    try {
      const life = await fetchProducts({ skus: [LIFETIME], type: 'in-app' });
      for (const p of life ?? []) out[p.id] = p.displayPrice;
    } catch {}
    for (const p of list ?? []) {
      const o = (p.subscriptionOffers ?? [])[0];
      if (o?.offerTokenAndroid) offers[p.id] = o.offerTokenAndroid;
      out[p.id] = o?.displayPrice || p.displayPrice;
    }
    return out;
  } catch { return {}; }
}
async function buy(sku) {
  try {
    if (!(await connect())) return showError(T.store);
    if (sku === LIFETIME) return void await requestPurchase({ type: 'in-app', request: { google: { skus: [sku] } } });
    const offerToken = offers[sku];
    await requestPurchase({ type: 'subs', request: { google: { skus: [sku], ...(offerToken ? { subscriptionOffers: [{ sku, offerToken }] } : {}) } } });
  } catch (e) { if (!isCancel(e)) showError(e?.message); }
}
async function restore() {
  try { if (await connect()) await restorePurchases(); } catch {}
  const answered = await refresh();
  if (!state.adFree) Alert.alert(T.restore, answered ? T.none : T.store);
}

/** Banner + "Remove ads" link, placed under the WebView. Nothing when ad-free or no ad loaded. */
export function AdArea() {
  const { adFree, adsReady } = useMon();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // No fill or no network at launch: try again later instead of giving up until the next launch.
  useEffect(() => {
    if (!failed) return undefined;
    const t = setTimeout(() => { setLoaded(false); setFailed(false); }, 60000);
    return () => clearTimeout(t);
  }, [failed]);
  const show = !adFree && adsReady && !failed;
  return (
    <>
      {show && (
        <View style={[s.wrap, !loaded && s.hidden]}>
          <BannerAd unitId={AD_UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
            requestOptions={{ requestNonPersonalizedAdsOnly: true }}
            onAdLoaded={() => setLoaded(true)} onAdFailedToLoad={() => setFailed(true)} />
          {loaded && <Pressable onPress={() => setOpen(true)} hitSlop={6} style={{ paddingVertical: 4 }}><Text style={s.link}>{T.remove}</Text></Pressable>}
        </View>
      )}
      <Paywall visible={open} onClose={close} />
    </>
  );
}

function Paywall({ visible, onClose }) {
  const { adFree } = useMon();
  const [prices, setPrices] = useState(null);
  const [sel, setSel] = useState(SUB_YEARLY);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setPrices(null); loadProducts().then(setPrices); } }, [visible]);
  useEffect(() => { if (visible && adFree) onClose(); }, [visible, adFree, onClose]);
  const loading = prices === null;
  const missing = !loading && (!prices[SUB_MONTHLY] || !prices[SUB_YEARLY]);
  const canBuy = !loading && !!prices[sel] && !busy;
  const opt = (sku, label, period, tag) => (
    <Pressable onPress={() => setSel(sku)} style={[s.opt, sel === sku && s.optOn]}>
      <View style={[s.radio, sel === sku && s.radioOn]} />
      <View style={{ flex: 1 }}>
        <Text style={s.optLabel}>{label}</Text>
        {tag ? <Text style={s.tag}>{tag}</Text> : null}
      </View>
      <Text style={s.price}>{prices?.[sku] ?? '—'} <Text style={s.period}>{period}</Text></Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: '#000' }} contentContainerStyle={{ padding: 20, paddingTop: 36, paddingBottom: 40 }}>
        <Pressable onPress={onClose} style={s.close} hitSlop={10}><Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }}>{T.close}</Text></Pressable>
        <Text style={s.title}>{T.title}</Text>
        <Text style={s.sub}>{T.sub}</Text>
        {loading ? <ActivityIndicator color="#30D158" style={{ marginVertical: 40 }} /> : (
          <View style={{ gap: 10, marginTop: 22 }}>
            {opt(SUB_MONTHLY, T.monthly, T.pm)}
            {opt(SUB_YEARLY, T.yearly, T.py, T.better)}
            {prices[LIFETIME] ? opt(LIFETIME, T.lifetime, T.once, T.forever) : null}
            {missing ? <Text style={s.err}>{T.na}</Text> : null}
          </View>
        )}
        <Pressable disabled={!canBuy} onPress={async () => { setBusy(true); await buy(sel); setBusy(false); }} style={[s.buy, { opacity: canBuy ? 1 : 0.4 }]}>
          {busy ? <ActivityIndicator color="#000" /> : <Text style={s.buyText}>{sel === LIFETIME ? T.buyOnce : T.buy}</Text>}
        </Pressable>
        <Pressable disabled={busy} onPress={async () => { setBusy(true); await restore(); setBusy(false); }} style={{ alignSelf: 'center', marginTop: 14, padding: 6 }}>
          <Text style={{ color: '#8E8E93', fontWeight: '700' }}>{T.restore}</Text>
        </Pressable>
        <Text style={s.legal}>{T.legal}</Text>
        <Pressable onPress={() => Linking.openURL(PRIVACY)}><Text style={[s.link, { textAlign: 'center', marginTop: 8 }]}>{T.privacy}</Text></Pressable>
      </ScrollView>
    </Modal>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', backgroundColor: '#000', paddingTop: 4 },
  hidden: { height: 1, opacity: 0, overflow: 'hidden' },
  link: { color: '#8E8E93', fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  close: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 12, backgroundColor: '#1C1C1E', borderRadius: 16 },
  title: { color: '#fff', fontSize: 26, fontWeight: '800', textAlign: 'center', marginTop: 24 },
  sub: { color: '#8E8E93', fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: '#1C1C1E', borderWidth: 1.5, borderColor: '#2C2C2E' },
  optOn: { borderColor: '#30D158' },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: '#8E8E93' },
  radioOn: { borderColor: '#30D158', backgroundColor: '#30D158' },
  optLabel: { color: '#fff', fontSize: 17, fontWeight: '700' },
  tag: { color: '#30D158', fontSize: 12, fontWeight: '700', marginTop: 2 },
  price: { color: '#fff', fontSize: 17, fontWeight: '800' },
  period: { color: '#8E8E93', fontSize: 13, fontWeight: '600' },
  err: { color: '#FF453A', textAlign: 'center', marginTop: 4 },
  buy: { marginTop: 22, height: 54, borderRadius: 16, backgroundColor: '#30D158', alignItems: 'center', justifyContent: 'center' },
  buyText: { color: '#000', fontSize: 17, fontWeight: '800' },
  legal: { color: '#636366', fontSize: 12, textAlign: 'center', marginTop: 18, lineHeight: 17 },
});
