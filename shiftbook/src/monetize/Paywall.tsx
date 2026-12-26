import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore, useT } from '../store';
import { C, num, R } from '../theme';
import { LIFETIME, PRIVACY_URL, SUB_MONTHLY, SUB_YEARLY } from './config';
import { Price } from './offers';
import { buy, closePaywall, loadProducts, Prices, restore, usePaywall, usePro } from './premium';

/** Mounted once in App; openPaywall() shows it from anywhere. */
export function PaywallHost() {
  const visible = usePaywall();
  const onClose = closePaywall;
  const t = useT();
  const insets = useSafeAreaInsets();
  const pro = usePro();
  const { settings } = useStore();
  const [prices, setPrices] = useState<Prices | null>(null);
  const [sel, setSel] = useState(SUB_YEARLY);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!visible) return; setPrices(null); loadProducts().then(setPrices); }, [visible]);
  useEffect(() => { if (visible && pro) onClose(); }, [visible, pro, onClose]);

  const loading = prices === null;
  const missing = !loading && (!prices[SUB_MONTHLY] || !prices[SUB_YEARLY]);
  const trial = prices?.[sel]?.trialDays;
  const canBuy = !loading && !!prices[sel] && !busy;

  async function onBuy() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setBusy(true); await buy(sel); setBusy(false);
  }
  async function onRestore() { setBusy(true); await restore(); setBusy(false); }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
        contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, paddingBottom: insets.bottom + 28 }}>
        <Pressable onPress={onClose} style={st.close} hitSlop={10}><Ionicons name="close" size={22} color={C.text} /></Pressable>
        <View style={st.icon}><Ionicons name="sparkles" size={30} color={C.bg} /></View>
        <Text style={st.title}>Shiftbook Pro</Text>
        <Text style={st.sub}>{t.proSub}</Text>
        <View style={st.feats}>
          <Feature icon="notifications" title={t.proAuto} sub={t.proAutoS} />
          <Feature icon="document-text" title={t.proImport} sub={t.proImportS} />
          <Feature icon="apps" title={t.proWidget} sub={t.proWidgetS} />
          <Feature icon="print" title={t.proPdf} sub={t.proPdfS} />
          <Feature icon="eye-off" title={t.proAds} sub={t.proAdsS} />
        </View>
        {settings.autoFree ? <Text style={st.free}>{t.proFree}</Text> : null}
        {loading ? <ActivityIndicator color={C.accent} style={{ marginVertical: 40 }} /> : (
          <View style={{ gap: 10, marginTop: 22 }}>
            <Option label={t.subMonthly} price={prices[SUB_MONTHLY]} period={t.perMonthShort} on={sel === SUB_MONTHLY} onPress={() => setSel(SUB_MONTHLY)} />
            <Option label={t.subYearly} price={prices[SUB_YEARLY]} period={t.perYearShort} tag={t.better} on={sel === SUB_YEARLY} onPress={() => setSel(SUB_YEARLY)} />
            {prices[LIFETIME] ? (
              <Option label={t.forever} price={prices[LIFETIME]} period={t.oneTime} tag={t.noSubTag} on={sel === LIFETIME} onPress={() => setSel(LIFETIME)} />
            ) : null}
            {missing && <Text style={st.err}>{t.pricesNA}</Text>}
          </View>
        )}
        <Pressable disabled={!canBuy} onPress={onBuy} style={[st.buy, { opacity: canBuy ? 1 : 0.4 }]}>
          {busy ? <ActivityIndicator color={C.bg} /> : <Text style={st.buyText}>{sel === LIFETIME ? t.buyOnce : trial ? t.tryFree : t.subscribe}</Text>}
        </Pressable>
        {trial ? <Text style={st.legal}>{t.trialNote.replace('{n}', String(trial)).replace('{p}', `${prices![sel].price} ${sel === SUB_YEARLY ? t.perYearShort : t.perMonthShort}`)}</Text> : null}
        <Pressable disabled={busy} onPress={onRestore} style={st.restore} hitSlop={6}><Text style={st.restoreText}>{t.restore}</Text></Pressable>
        <Text style={st.legal}>{t.subLegal}</Text>
        <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} hitSlop={6}><Text style={st.link}>{t.privacy}</Text></Pressable>
      </ScrollView>
    </Modal>
  );
}

function Feature({ icon, title, sub }: { icon: keyof typeof Ionicons.glyphMap; title: string; sub: string }) {
  return (
    <View style={st.feat}>
      <View style={st.featIcon}><Ionicons name={icon} size={18} color={C.accent} /></View>
      <View style={{ flex: 1 }}>
        <Text style={st.featT}>{title}</Text>
        <Text style={st.featS}>{sub}</Text>
      </View>
    </View>
  );
}

function Option({ label, price, period, tag, on, onPress }: { label: string; price?: Price; period: string; tag?: string; on: boolean; onPress: () => void }) {
  const t = useT();
  const sub = price?.trialDays ? t.trialDays.replace('{n}', String(price.trialDays)) : tag;
  return (
    <Pressable onPress={() => { Haptics.selectionAsync().catch(() => {}); onPress(); }} style={[st.opt, on && st.optOn]}>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? C.accent : C.muted} />
      <View style={{ flex: 1 }}>
        <Text style={st.optLabel}>{label}</Text>
        {sub && <Text style={st.tag}>{sub}</Text>}
      </View>
      <Text style={[st.price, num]}>{price?.price ?? '—'} <Text style={st.period}>{period}</Text></Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  close: { alignSelf: 'flex-end', padding: 6, backgroundColor: C.card2, borderRadius: 20 },
  icon: { width: 64, height: 64, borderRadius: 20, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 8 },
  title: { color: C.text, fontSize: 26, fontWeight: '800', textAlign: 'center', marginTop: 16 },
  sub: { color: C.muted, fontSize: 15, textAlign: 'center', marginTop: 8, lineHeight: 21 },
  feats: { gap: 12, marginTop: 20 },
  feat: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  featIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  featT: { color: C.text, fontSize: 16, fontWeight: '700' },
  featS: { color: C.muted, fontSize: 13, marginTop: 1 },
  free: { color: C.money, fontSize: 13, fontWeight: '600', textAlign: 'center', marginTop: 16, lineHeight: 18 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: R.md, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.border },
  optOn: { borderColor: C.accent },
  optLabel: { color: C.text, fontSize: 17, fontWeight: '700' },
  tag: { color: C.money, fontSize: 12, fontWeight: '700', marginTop: 2 },
  price: { color: C.text, fontSize: 17, fontWeight: '800' },
  period: { color: C.muted, fontSize: 13, fontWeight: '600' },
  err: { color: C.danger, textAlign: 'center', marginTop: 4 },
  buy: { marginTop: 22, height: 54, borderRadius: R.md, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  buyText: { color: C.bg, fontSize: 17, fontWeight: '800' },
  restore: { alignSelf: 'center', marginTop: 14, padding: 6 },
  restoreText: { color: C.muted, fontWeight: '700' },
  legal: { color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 18, lineHeight: 17 },
  link: { color: C.muted, fontSize: 12, textAlign: 'center', marginTop: 8, textDecorationLine: 'underline' },
});
