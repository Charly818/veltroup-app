import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LIFETIME, SUB_MONTHLY, SUB_YEARLY } from '../ads';
import { buy, loadProducts, Prices, restore, useAdFree } from '../premium';
import { C, num, R } from '../theme';

const TERMS = Platform.OS === 'android'
  ? 'https://play.google.com/about/play-terms/'
  : 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const PRIVACY = 'https://charly818.github.io/veltroup/velotrek/privacy.html';

export function Paywall({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const adFree = useAdFree();
  const [prices, setPrices] = useState<Prices | null>(null);
  const [sel, setSel] = useState(SUB_YEARLY);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setPrices(null);
    loadProducts().then(setPrices);
  }, [visible]);

  useEffect(() => { if (visible && adFree) onClose(); }, [visible, adFree, onClose]);

  const loading = prices === null;
  const missing = !loading && (!prices[SUB_MONTHLY] || !prices[SUB_YEARLY]);
  const canBuy = !loading && !!prices[sel] && !busy;

  async function onBuy() {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBusy(true);
    await buy(sel);
    setBusy(false);
  }
  async function onRestore() {
    setBusy(true);
    await restore();
    setBusy(false);
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
        contentContainerStyle={{ padding: 20, paddingTop: 20 + (Platform.OS === 'android' ? insets.top : 0), paddingBottom: insets.bottom + 28 }}>
        <Pressable onPress={onClose} style={styles.close} hitSlop={10}>
          <Ionicons name="close" size={22} color={C.text} />
        </Pressable>

        <View style={styles.icon}><Ionicons name="sparkles" size={30} color="#0A0B0D" /></View>
        <Text style={styles.title}>Velotrek без реклами</Text>
        <Text style={styles.sub}>Підписка лише прибирає рекламу. Усі функції й так безкоштовні.</Text>

        {loading ? (
          <ActivityIndicator color={C.accent} style={{ marginVertical: 40 }} />
        ) : (
          <View style={{ gap: 10, marginTop: 22 }}>
            <Option label="Щомісяця" price={prices[SUB_MONTHLY]} period="/ міс" on={sel === SUB_MONTHLY}
              onPress={() => setSel(SUB_MONTHLY)} />
            <Option label="Щороку" price={prices[SUB_YEARLY]} period="/ рік" tag="Вигідніше" on={sel === SUB_YEARLY}
              onPress={() => setSel(SUB_YEARLY)} />
            {prices[LIFETIME] ? (
              <Option label="Назавжди" price={prices[LIFETIME]} period="один раз" tag="Без підписки" on={sel === LIFETIME}
                onPress={() => setSel(LIFETIME)} />
            ) : null}
            {missing && <Text style={styles.err}>Ціни недоступні, спробуй пізніше</Text>}
          </View>
        )}

        <Pressable disabled={!canBuy} onPress={onBuy} style={{ marginTop: 22, opacity: canBuy ? 1 : 0.4 }}>
          <LinearGradient colors={[C.accent, '#8BE82A']} style={styles.buy}>
            {busy ? <ActivityIndicator color="#0A0B0D" /> : <Text style={styles.buyText}>{sel === LIFETIME ? 'Купити' : 'Підписатися'}</Text>}
          </LinearGradient>
        </Pressable>

        <Pressable disabled={busy} onPress={onRestore} style={styles.restore} hitSlop={6}>
          <Text style={styles.restoreText}>Відновити покупки</Text>
        </Pressable>

        <Text style={styles.legal}>
          {Platform.OS === 'android'
            ? 'Підписка продовжується автоматично, поки ти її не скасуєш у Google Play → Платежі й підписки.'
            : 'Підписка продовжується автоматично, поки ти її не скасуєш у налаштуваннях Apple ID щонайменше за 24 год до кінця періоду.'}
        </Text>
        <View style={styles.links}>
          <Text style={styles.link} onPress={() => Linking.openURL(TERMS)}>Умови використання</Text>
          <Text style={styles.legal}>·</Text>
          <Text style={styles.link} onPress={() => Linking.openURL(PRIVACY)}>Політика конфіденційності</Text>
        </View>
      </ScrollView>
    </Modal>
  );
}

function Option({ label, price, period, tag, on, onPress }: {
  label: string; price?: string; period: string; tag?: string; on: boolean; onPress: () => void;
}) {
  return (
    <Pressable onPress={() => { Haptics.selectionAsync(); onPress(); }}
      style={[styles.opt, on && { borderColor: C.accent, backgroundColor: 'rgba(198,255,61,0.07)' }]}>
      <View style={[styles.radio, on && { borderColor: C.accent }]}>{on && <View style={styles.dot} />}</View>
      <View style={{ flex: 1 }}>
        <Text style={styles.optLabel}>{label}</Text>
        {tag ? <Text style={styles.tag}>{tag}</Text> : null}
      </View>
      <Text style={styles.price}>{price ?? '—'}<Text style={styles.period}> {period}</Text></Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  close: {
    alignSelf: 'flex-end', width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center',
  },
  icon: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: C.accent,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: 8,
  },
  title: { color: C.text, fontSize: 28, fontWeight: '900', textAlign: 'center', marginTop: 16 },
  sub: { color: C.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 8 },
  opt: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: R.md,
    backgroundColor: C.cardSolid, borderWidth: 1.5, borderColor: C.border,
  },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.dim, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent },
  optLabel: { color: C.text, fontSize: 16, fontWeight: '800' },
  tag: { color: C.accent, fontSize: 12, fontWeight: '800', marginTop: 2 },
  price: { color: C.text, fontSize: 17, fontWeight: '900', ...num },
  period: { color: C.muted, fontSize: 12, fontWeight: '700' },
  err: { color: C.warn, fontSize: 13, fontWeight: '700', textAlign: 'center', marginTop: 4 },
  buy: { height: 56, borderRadius: R.md, alignItems: 'center', justifyContent: 'center' },
  buyText: { color: '#0A0B0D', fontSize: 17, fontWeight: '900' },
  restore: { alignSelf: 'center', paddingVertical: 14 },
  restoreText: { color: C.text, fontSize: 15, fontWeight: '700' },
  legal: { color: C.dim, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 8 },
  link: { color: C.muted, fontSize: 11, textDecorationLine: 'underline' },
});
