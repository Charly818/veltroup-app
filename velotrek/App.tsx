import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { adPause, initAds } from './src/ads';
import { kmh, Ride, RideSummary } from './src/geo';
import { initPremium, isAdFree, premiumCached } from './src/premium';
import { askOnce, syncFinished, tidyHealth } from './src/healthSync';
import { HistoryScreen } from './src/screens/HistoryScreen';
import { RideDetail } from './src/screens/RideDetail';
import { RideScreen } from './src/screens/RideScreen';
import {
  DEFAULT_SETTINGS, listRides, loadSettings, migrateRides, onRidesChanged, saveRide, saveSettings, Settings,
} from './src/storage';
import { C } from './src/theme';
import { clearActive, isRecording, setTrackerSettings, useRide } from './src/tracker';

type Tab = 'ride' | 'history';
const TAB_H = 64;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const ride = useRide();
  const [tab, setTab] = useState<Tab>('ride');
  const [rides, setRides] = useState<RideSummary[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [openId, setOpenId] = useState<string | null>(null);
  const [badges, setBadges] = useState<string[]>([]);
  const riding = ride.status !== 'idle';

  const reload = useCallback(() => { listRides().then(setRides); }, []);
  useEffect(() => {
    reload();
    loadSettings().then(s => { setSettings(s); setTrackerSettings(s); });
    void migrateRides();
    void tidyHealth();
    return onRidesChanged(reload);
  }, [reload]);

  // підписка «без реклами» і реклама — після першого рендера, нічого не блокують
  useEffect(() => {
    initPremium();
    premiumCached.then(adFree => { if (!adFree) initAds(() => !isAdFree() && !isRecording()); });
  }, []);

  const updateSettings = (s: Settings) => { setSettings(s); setTrackerSettings(s); saveSettings(s); };

  const today = new Date().toDateString();
  const week = useMemo(() => {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // через setDate, щоб перехід на літній час не зсував тиждень
    const from = d.getTime();
    const w = rides.filter(r => r.startedAt >= from);
    return { km: w.reduce((s, r) => s + r.distance, 0) / 1000, rides: w.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rides, today]);

  async function onFinished(r: Ride) {
    const b: string[] = [];
    if (rides.length) {
      if (r.distance > Math.max(...rides.map(x => x.distance))) b.push('Найдовша поїздка');
      if (r.maxSpeed > Math.max(...rides.map(x => x.maxSpeed))) b.push(`Рекорд швидкості ${kmh(r.maxSpeed).toFixed(1)} км/год`);
      const avg = (x: { distance: number; movingMs: number }) => (x.movingMs ? x.distance / x.movingMs : 0);
      if (r.distance > 3000 && avg(r) > Math.max(...rides.filter(x => x.distance > 3000).map(avg), 0)) b.push('Найшвидша середня');
      if (r.elevGain > 30 && r.elevGain > Math.max(...rides.map(x => x.elevGain))) b.push('Найбільший набір висоти');
    } else b.push('Перша поїздка!');
    const total = rides.reduce((s, x) => s + x.distance, 0);
    for (const m of [100, 250, 500, 1000, 2500, 5000, 10000]) {
      if (total / 1000 < m && (total + r.distance) / 1000 >= m) b.push(`${m} км загалом`);
    }
    try {
      await saveRide(r);
    } catch {
      // чернетка лишається на диску й відновиться після перезапуску
      Alert.alert('Не вдалося зберегти поїздку', 'Звільніть місце на телефоні й перезапустіть застосунок: поїздка відновиться.');
      return;
    }
    await clearActive();
    // вікно дозволу показуємо до підсумку поїздки: два вікна водночас iOS не відкриє
    if (settings.health && (await askOnce().catch(() => null)) === 'ok') void syncFinished(r);
    setBadges(b);
    setOpenId(r.id);
  }

  // перемикання вкладок: плавне перетікання
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(fade, { toValue: tab === 'ride' ? 0 : 1, useNativeDriver: true, damping: 20, stiffness: 180 }).start();
  }, [tab, fade]);

  // таб-бар ховається під час запису поїздки
  const hide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (riding) setTab('ride');
    Animated.spring(hide, { toValue: riding ? 1 : 0, useNativeDriver: true, damping: 18 }).start();
  }, [riding, hide]);

  const tabInset = riding ? insets.bottom : insets.bottom + TAB_H + 12;

  return (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
        pointerEvents={tab === 'ride' ? 'auto' : 'none'}>
        <RideScreen onFinished={onFinished} week={week} bottomInset={tabInset}
          mapTheme={settings.mapTheme} userMarker={settings.userMarker} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, {
        opacity: fade,
        transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }],
      }]} pointerEvents={tab === 'history' ? 'auto' : 'none'}>
        <HistoryScreen rides={rides} settings={settings} onSettings={updateSettings} active={tab === 'history' && !riding}
          onOpen={id => { setBadges([]); setOpenId(id); }} bottomInset={tabInset} />
      </Animated.View>

      <Animated.View pointerEvents={riding ? 'none' : 'box-none'} style={[styles.tabWrap, {
        bottom: insets.bottom + 6,
        transform: [{ translateY: hide.interpolate({ inputRange: [0, 1], outputRange: [0, 140] }) }],
      }]}>
        <TabBar tab={tab} onChange={setTab} />
      </Animated.View>

      <RideDetail id={openId} badges={badges} mapTheme={settings.mapTheme} onClose={() => { setOpenId(null); setBadges([]); adPause(); }} />
    </View>
  );
}

function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: tab === 'ride' ? 0 : 1, useNativeDriver: true, damping: 16, stiffness: 200 }).start();
  }, [tab, x]);
  const items: [Tab, keyof typeof Ionicons.glyphMap, string][] = [
    ['ride', 'bicycle', 'Їзда'], ['history', 'stats-chart', 'Історія'],
  ];
  const half = (w - 12) / 2;
  return (
    <BlurView intensity={50} tint="dark" style={styles.tabBar} onLayout={e => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <Animated.View style={[styles.indicator, {
          width: half, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, half] }) }],
        }]} />
      )}
      {items.map(([key, icon, label]) => {
        const on = tab === key;
        return (
          <Pressable key={key} style={styles.tabBtn}
            onPress={() => { if (!on) { Haptics.selectionAsync(); onChange(key); } }}>
            <Ionicons name={icon} size={20} color={on ? '#0A0B0D' : C.muted} />
            <Text style={[styles.tabText, { color: on ? '#0A0B0D' : C.muted }]}>{label}</Text>
          </Pressable>
        );
      })}
    </BlurView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  tabWrap: { position: 'absolute', left: 40, right: 40 },
  tabBar: {
    height: TAB_H, borderRadius: TAB_H / 2, flexDirection: 'row', padding: 6, overflow: 'hidden',
    backgroundColor: 'rgba(24,26,31,0.7)', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  indicator: { position: 'absolute', top: 6, left: 6, bottom: 6, borderRadius: (TAB_H - 12) / 2, backgroundColor: C.accent },
  tabBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  tabText: { fontSize: 15, fontWeight: '800' },
});
