import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AdBanner } from '../components/AdBanner';
import { useEnter, useTweenNumber } from '../components/anim';
import { Paywall } from '../components/Paywall';
import { useAdFree } from '../premium';
import { RouteThumb } from '../components/Track';
import { fmtDate, fmtDuration, kmh, rideTitle, RideSummary } from '../geo';
import { askAccess, HEALTH, openHealth } from '../health';
import { Settings } from '../storage';
import { C, num, R } from '../theme';
import { plural } from './RideScreen';

type Props = {
  rides: RideSummary[];
  settings: Settings;
  onSettings: (s: Settings) => void;
  onOpen: (id: string) => void;
  bottomInset: number;
  /** вкладка на екрані — лише тоді показуємо банер */
  active: boolean;
};

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export function HistoryScreen({ rides, settings, onSettings, onOpen, bottomInset, active }: Props) {
  const insets = useSafeAreaInsets();
  const adFree = useAdFree();
  const [adH, setAdH] = useState(0);
  const [paywall, setPaywall] = useState(false);
  const closePaywall = useCallback(() => setPaywall(false), []);

  async function toggleHealth(on: boolean) {
    onSettings({ ...settings, health: on });
    if (!on) return;
    const a = await askAccess().catch(() => 'unavailable' as const);
    if (a !== 'ok') healthAlert(a);
  }

  const today = startOfDay(Date.now());
  const stats = useMemo(() => {
    const dow = (new Date(today).getDay() + 6) % 7; // пн = 0
    // межі днів через setDate: доба при переході на літній/зимовий час триває 23 або 25 годин
    const day = (i: number) => { const x = new Date(today); x.setDate(x.getDate() - dow + i); return x.getTime(); };
    const weekStart = day(0);
    const d = new Date(today); d.setDate(1);
    const monthStart = d.getTime();
    const sum = (from: number) => rides.filter(r => r.startedAt >= from).reduce((s, r) => s + r.distance, 0) / 1000;
    const days = Array.from({ length: 7 }, (_, i) => {
      const from = day(i), to = day(i + 1);
      return rides.filter(r => r.startedAt >= from && r.startedAt < to).reduce((s, r) => s + r.distance, 0) / 1000;
    });
    return {
      week: sum(weekStart), month: sum(monthStart), total: sum(0), days, todayIdx: dow,
      longest: Math.max(0, ...rides.map(r => r.distance)) / 1000,
      fastest: Math.max(0, ...rides.map(r => kmh(r.maxSpeed))),
    };
  }, [rides, today]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: bottomInset + adH + 24, paddingHorizontal: 16 }}>
      <Text style={styles.h1}>Історія</Text>

      <View style={styles.row}>
        <Total label="Тиждень" value={stats.week} color={C.accent} delay={0} />
        <Total label="Місяць" value={stats.month} color={C.accent2} delay={60} />
        <Total label="Всього" value={stats.total} color={C.warn} delay={120} />
      </View>

      <WeekChart days={stats.days} todayIdx={stats.todayIdx} />

      {rides.length > 0 && (
        <View style={styles.row}>
          <Record icon="trophy" label="Найдовша" value={`${stats.longest.toFixed(1)} км`} />
          <Record icon="flash" label="Рекорд швидкості" value={`${stats.fastest.toFixed(1)} км/год`} />
        </View>
      )}

      <Text style={styles.h2}>Поїздки</Text>
      {rides.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="bicycle-outline" size={48} color={C.dim} />
          <Text style={styles.emptyText}>Тут з'являться ваші поїздки.{'\n'}Натисніть «Старт» на вкладці «Їзда».</Text>
        </View>
      ) : (
        rides.map((r, i) => <RideCard key={r.id} r={r} delay={Math.min(i, 8) * 50} onPress={() => onOpen(r.id)} />)
      )}

      <Text style={styles.h2}>Налаштування</Text>
      <View style={styles.card}>
        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.setTitle}>Вага</Text>
            <Text style={styles.setSub}>Для підрахунку калорій</Text>
          </View>
          <Stepper value={settings.weight} onChange={w => onSettings({ ...settings, weight: w })} />
        </View>
        <View style={styles.sep} />
        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.setTitle}>Автопауза</Text>
            <Text style={styles.setSub}>Час зупиняється на світлофорах</Text>
          </View>
          <Switch value={settings.autoPause} trackColor={{ true: C.accent }}
            onValueChange={v => onSettings({ ...settings, autoPause: v })} />
        </View>
        <View style={styles.sep} />
        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.setTitle}>Сповіщення кожного км</Text>
            <Text style={styles.setSub}>Вібрація і банер із часом кілометра</Text>
          </View>
          <Switch value={settings.splitAlerts} trackColor={{ true: C.accent }}
            onValueChange={v => onSettings({ ...settings, splitAlerts: v })} />
        </View>
        {Platform.OS === 'ios' && (
          <>
            <View style={styles.sep} />
            <View style={styles.setRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.setTitle}>Live Activity</Text>
                <Text style={styles.setSub}>Швидкість і дистанція на заблокованому екрані та в Dynamic Island</Text>
              </View>
              <Switch value={settings.liveActivity} trackColor={{ true: C.accent }}
                onValueChange={v => onSettings({ ...settings, liveActivity: v })} />
            </View>
          </>
        )}
        <View style={styles.sep} />
        <View style={styles.setRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.setTitle}>{HEALTH.name}</Text>
            <Text style={styles.setSub}>Кожна поїздка записується в {HEALTH.into} як велотренування</Text>
          </View>
          <Switch value={settings.health} trackColor={{ true: C.accent }} accessibilityLabel={HEALTH.name}
            onValueChange={toggleHealth} />
        </View>
        <View style={styles.sep} />
        <Text style={styles.setTitle}>Тема карти</Text>
        <Segmented value={settings.mapTheme} onChange={v => onSettings({ ...settings, mapTheme: v })}
          options={Platform.OS === 'android'
            ? [['dark', 'Темна'], ['muted', 'Світла'], ['satellite', 'Кольорова']]
            : [['dark', 'Темна'], ['muted', 'Приглушена'], ['satellite', 'Супутник'], ['hybrid', 'Гібрид']]} />
        <View style={styles.sep} />
        <Text style={styles.setTitle}>Позначка на карті</Text>
        <Segmented value={settings.userMarker} onChange={v => onSettings({ ...settings, userMarker: v })}
          options={[['arrow', 'Стрілка'], ['dot', 'Кружечок']]} />
        <View style={styles.sep} />
        <Pressable style={styles.setRow} disabled={adFree}
          onPress={() => { Haptics.selectionAsync(); setPaywall(true); }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.setTitle}>Без реклами</Text>
            <Text style={styles.setSub}>Підписка на місяць або рік</Text>
          </View>
          {adFree
            ? <Text style={styles.active}>Активно ✓</Text>
            : <Ionicons name="chevron-forward" size={18} color={C.dim} />}
        </Pressable>
      </View>
    </ScrollView>
      {active && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: bottomInset }}>
          <AdBanner onHeight={setAdH} />
        </View>
      )}
      <Paywall visible={paywall} onClose={closePaywall} />
    </View>
  );
}

/** Пояснює, чому поїздка не записується в «Здоров'я» / Health Connect. */
export function healthAlert(a: 'denied' | 'unavailable') {
  if (a === 'unavailable') { Alert.alert(`${HEALTH.name} недоступний на цьому телефоні`); return; }
  Alert.alert(`Немає дозволу на запис у ${HEALTH.into}`, HEALTH.help, [
    { text: 'Не зараз', style: 'cancel' },
    { text: 'Відкрити', onPress: openHealth },
  ]);
}

function Total({ label, value, color, delay }: { label: string; value: number; color: string; delay: number }) {
  const v = useTweenNumber(value, 900);
  const enter = useEnter(delay);
  return (
    <Animated.View style={[styles.card, styles.total, enter]}>
      <Text style={styles.totalLabel}>{label}</Text>
      <Text style={[styles.totalValue, { color }]} numberOfLines={1} adjustsFontSizeToFit>{v.toFixed(1)}</Text>
      <Text style={styles.totalUnit}>км</Text>
    </Animated.View>
  );
}

const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
function WeekChart({ days, todayIdx }: { days: number[]; todayIdx: number }) {
  const max = Math.max(1, ...days);
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 900, easing: Easing.out(Easing.back(1.3)), useNativeDriver: false }).start();
  }, [days, grow]);
  return (
    <View style={[styles.card, { marginBottom: 10 }]}>
      <Text style={styles.cardTitle}>Цей тиждень</Text>
      <View style={styles.chart}>
        {days.map((d, i) => (
          <View key={i} style={styles.barCol}>
            <Text style={styles.barVal}>{d > 0 ? d.toFixed(d < 10 ? 1 : 0) : ''}</Text>
            <View style={styles.barTrack}>
              <Animated.View style={[styles.bar, {
                backgroundColor: i === todayIdx ? C.accent : 'rgba(198,255,61,0.45)',
                height: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${Math.max(d > 0 ? 6 : 0, (d / max) * 100)}%`] }),
              }]} />
            </View>
            <Text style={[styles.barDay, i === todayIdx && { color: C.text }]}>{DAYS[i]}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Record({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={[styles.card, { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
      <View style={styles.recIcon}><Ionicons name={icon} size={16} color="#0A0B0D" /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.totalLabel}>{label}</Text>
        <Text style={styles.recVal} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      </View>
    </View>
  );
}

function RideCard({ r, delay, onPress }: { r: RideSummary; delay: number; onPress: () => void }) {
  const enter = useEnter(delay);
  const s = useRef(new Animated.Value(1)).current;
  const avg = r.movingMs > 0 ? kmh(r.distance / (r.movingMs / 1000)) : 0;
  return (
    <Animated.View style={[enter, { transform: [...enter.transform, { scale: s }] }]}>
      <Pressable
        onPressIn={() => Animated.spring(s, { toValue: 0.97, useNativeDriver: true }).start()}
        onPressOut={() => Animated.spring(s, { toValue: 1, useNativeDriver: true, friction: 4 }).start()}
        onPress={() => { Haptics.selectionAsync(); onPress(); }}
        style={[styles.card, styles.rideCard]}
      >
        <View style={styles.thumb}><RouteThumb pts={r.preview} size={64} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.rideTitle}>{rideTitle(r.startedAt)}</Text>
          <Text style={styles.rideDate}>{fmtDate(r.startedAt)}</Text>
          <View style={styles.rideStats}>
            <Text style={styles.rideKm}>{(r.distance / 1000).toFixed(2)}<Text style={styles.rideUnit}> км</Text></Text>
            <Text style={styles.rideMeta}>{fmtDuration(r.movingMs, true)} · {avg.toFixed(1)} км/год</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color={C.dim} />
      </Pressable>
    </Animated.View>
  );
}

function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  return (
    <View style={styles.seg}>
      {options.map(([key, label]) => {
        const on = key === value;
        return (
          <Pressable key={key} style={[styles.segBtn, on && { backgroundColor: C.accent }]}
            onPress={() => { if (!on) { Haptics.selectionAsync(); onChange(key); } }}>
            <Text style={[styles.segText, { color: on ? '#0A0B0D' : C.muted }]} numberOfLines={1} adjustsFontSizeToFit>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const btn = (d: number, icon: 'remove' | 'add') => (
    <Pressable hitSlop={8} style={styles.stepBtn}
      onPress={() => { Haptics.selectionAsync(); onChange(Math.min(200, Math.max(30, value + d))); }}>
      <Ionicons name={icon} size={18} color={C.text} />
    </Pressable>
  );
  return (
    <View style={styles.stepper}>
      {btn(-1, 'remove')}
      <Text style={styles.stepVal}>{value} кг</Text>
      {btn(1, 'add')}
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { color: C.text, fontSize: 34, fontWeight: '900', letterSpacing: -0.5, marginBottom: 14 },
  h2: { color: C.text, fontSize: 20, fontWeight: '800', marginTop: 18, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  card: {
    backgroundColor: C.cardSolid, borderRadius: R.md, padding: 14,
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  cardTitle: { color: C.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  total: { flex: 1 },
  totalLabel: { color: C.muted, fontSize: 12, fontWeight: '700' },
  totalValue: { fontSize: 28, fontWeight: '900', marginTop: 4, ...num },
  totalUnit: { color: C.muted, fontSize: 12, fontWeight: '600' },
  chart: { flexDirection: 'row', height: 140, marginTop: 10, gap: 8 },
  barCol: { flex: 1, alignItems: 'center' },
  barVal: { color: C.muted, fontSize: 10, fontWeight: '700', height: 14, ...num },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 8, overflow: 'hidden' },
  bar: { width: '100%', borderRadius: 8 },
  barDay: { color: C.muted, fontSize: 11, fontWeight: '700', marginTop: 6 },
  recIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.warn, alignItems: 'center', justifyContent: 'center' },
  recVal: { color: C.text, fontSize: 16, fontWeight: '800', ...num },
  empty: { alignItems: 'center', paddingVertical: 36, gap: 12 },
  emptyText: { color: C.muted, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  rideCard: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 10 },
  thumb: { width: 64, height: 64, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.04)' },
  rideTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
  rideDate: { color: C.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  rideStats: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 6 },
  rideKm: { color: C.accent, fontSize: 22, fontWeight: '900', ...num },
  rideUnit: { fontSize: 13, color: C.muted, fontWeight: '700' },
  rideMeta: { color: C.muted, fontSize: 12, fontWeight: '600', ...num },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  setTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  setSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  active: { color: C.accent, fontSize: 14, fontWeight: '800' },
  seg: { flexDirection: 'row', gap: 4, padding: 4, marginTop: 8, borderRadius: R.sm, backgroundColor: 'rgba(255,255,255,0.05)' },
  segBtn: { flex: 1, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segText: { fontSize: 13, fontWeight: '800' },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginVertical: 10 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  stepVal: { color: C.text, fontWeight: '800', fontSize: 15, minWidth: 54, textAlign: 'center', ...num },
});
