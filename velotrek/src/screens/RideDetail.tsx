import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { MapView, MapViewRef, Marker } from '../map';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { AdBanner } from '../components/AdBanner';
import { useEnter } from '../components/anim';
import { ShareSheet } from '../components/ShareSheet';
import { StatTile } from '../components/StatTile';
import { SpeedTrack } from '../components/Track';
import { fmtDate, fmtDuration, fmtKm, haversine, kmh, Ride, rideTitle, toGpx } from '../geo';
import { HEALTH } from '../health';
import { forgetRide, syncByHand, useHealthMark } from '../healthSync';
import { deleteRide, getRide, MapTheme } from '../storage';
import { C, mapThemeProps, num, R } from '../theme';
import { healthAlert } from './HistoryScreen';

type Props = { id: string | null; badges?: string[]; onClose: () => void; mapTheme: MapTheme };

export function RideDetail({ id, badges = [], onClose, mapTheme }: Props) {
  const [ride, setRide] = useState<Ride | null>(null);
  const insets = useSafeAreaInsets();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!id) return; // під час закриття лишаємо вміст, щоб не блимав індикатор
    let alive = true;
    setRide(null);
    const fail = () => { if (alive) { Alert.alert('Не вдалося відкрити поїздку'); close.current(); } };
    getRide(id).then(r => { if (!r) fail(); else if (alive) setRide(r); }).catch(fail);
    return () => { alive = false; };
  }, [id]);

  return (
    <Modal visible={!!id} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {!ride ? (
          <ActivityIndicator color={C.accent} style={{ marginTop: 120 }} />
        ) : (
          <>
            <Content key={ride.id} ride={ride} badges={badges} onClose={onClose} mapTheme={mapTheme} />
            <View style={{ paddingBottom: insets.bottom }}>
              <AdBanner />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

function Content({ ride, badges, onClose, mapTheme }: {
  ride: Ride; badges: string[]; onClose: () => void; mapTheme: MapTheme;
}) {
  const map = useRef<MapViewRef>(null);
  // на Android вікно на весь екран і заходить під статус-бар, на iOS це картка
  const insets = useSafeAreaInsets();
  const top = Platform.OS === 'android' ? insets.top : 0;
  const coords = useMemo(() => ride.points.map(p => ({ latitude: p.lat, longitude: p.lon })), [ride]);
  const avg = ride.movingMs > 0 ? kmh(ride.distance / (ride.movingMs / 1000)) : 0;

  const [card, setCard] = useState(false);
  const mark = useHealthMark(ride.id);

  const fit = () => map.current?.fitToCoordinates(coords, {
    edgePadding: { top: 60 + top, bottom: 40, left: 40, right: 40 }, animated: true,
  });

  async function shareGpx() {
    try {
      const name = `velotrek-${new Date(ride.startedAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.gpx`;
      const f = new File(Paths.cache, name);
      if (f.exists) f.delete();
      f.create();
      await f.write(toGpx(ride));
      await Sharing.shareAsync(f.uri, { mimeType: 'application/gpx+xml', UTI: 'com.topografix.gpx', dialogTitle: 'GPX-трек' });
    } catch (e) {
      Alert.alert('Не вдалося поділитися', String(e));
    }
  }

  function remove() {
    Alert.alert('Видалити поїздку?', mark && mark !== 'other'
      ? `Вона зникне і ${HEALTH.from}. Цю дію не можна скасувати.` : 'Цю дію не можна скасувати.', [
      { text: 'Скасувати', style: 'cancel' },
      {
        text: 'Видалити', style: 'destructive',
        onPress: async () => { await deleteRide(ride.id); forgetRide(ride.id).catch(() => {}); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); onClose(); },
      },
    ]);
  }

  const first = ride.points[0], last = ride.points[ride.points.length - 1];

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
      <View style={[styles.mapBox, { height: 340 + top }]}>
        <MapView
          ref={map} style={StyleSheet.absoluteFill} {...mapThemeProps(mapTheme)}
          onMapReady={() => setTimeout(fit, 250)} showsPointsOfInterests={false}
          {...(Platform.OS === 'android' ? { attributionPosition: { bottom: 12, left: 12 } } : {})}
        >
          <SpeedTrack points={ride.points} version={0} />
          <Marker coordinate={{ latitude: first.lat, longitude: first.lon }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.pin, { backgroundColor: C.accent2 }]} />
          </Marker>
          <Marker coordinate={{ latitude: last.lat, longitude: last.lon }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.pin, { backgroundColor: C.danger }]}><Ionicons name="flag" size={10} color="#fff" /></View>
          </Marker>
        </MapView>
        <Pressable onPress={onClose} style={[styles.close, { top: 14 + top }]} hitSlop={10}>
          <Ionicons name="chevron-down" size={22} color={C.text} />
        </Pressable>
        <Legend />
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        <Text style={styles.title}>{rideTitle(ride.startedAt)}</Text>
        <Text style={styles.date}>
          {fmtDate(ride.startedAt)} · {new Date(ride.startedAt).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}
        </Text>

        {badges.length > 0 && (
          <View style={styles.badges}>
            {badges.map((b, i) => <Badge key={b} text={b} delay={300 + i * 120} />)}
          </View>
        )}

        <View style={styles.grid}>
          <StatTile icon="map" label="Дистанція" value={fmtKm(ride.distance)} unit="км" big delay={80} />
          <StatTile icon="time" label="Час руху" value={fmtDuration(ride.movingMs)} big delay={130} color={C.accent2} />
        </View>
        <View style={styles.grid}>
          <StatTile icon="speedometer" label="Сер." value={avg.toFixed(1)} unit="км/г" delay={180} color={C.accent2} />
          <StatTile icon="flash" label="Макс." value={kmh(ride.maxSpeed).toFixed(1)} unit="км/г" delay={230} color={C.danger} />
        </View>
        <View style={styles.grid}>
          <StatTile icon="trending-up" label="Набір" value={Math.round(ride.elevGain).toString()} unit="м" delay={280} color={C.warn} />
          <StatTile icon="flame" label="Калорії" value={Math.round(ride.kcal).toString()} unit="ккал" delay={330} color={C.warn} />
          <StatTile icon="hourglass" label="Загалом" value={fmtDuration(ride.totalMs)} delay={380} color={C.muted} />
        </View>

        <SpeedChart ride={ride} />
        <Splits ride={ride} />

        <HealthRow ride={ride} />

        <View style={styles.actions}>
          <Pressable style={[styles.action, { backgroundColor: C.accent }]} onPress={() => setCard(true)}>
            <Ionicons name="image-outline" size={18} color="#0A0B0D" />
            <Text style={[styles.actionText, { color: '#0A0B0D' }]}>Поділитися</Text>
          </Pressable>
          <Pressable style={[styles.action, { backgroundColor: 'rgba(255,255,255,0.08)', flex: 0, paddingHorizontal: 18 }]}
            onPress={shareGpx} accessibilityLabel="Файл GPX">
            <Text style={[styles.actionText, { color: C.text }]}>GPX</Text>
          </Pressable>
          <Pressable style={[styles.action, { backgroundColor: 'rgba(255,77,94,0.14)', flex: 0, paddingHorizontal: 18 }]} onPress={remove}
            accessibilityLabel="Видалити поїздку">
            <Ionicons name="trash-outline" size={18} color={C.danger} />
          </Pressable>
        </View>
      </View>
      <ShareSheet ride={ride} visible={card} onClose={() => setCard(false)} />
    </ScrollView>
  );
}

/** Чи записана поїздка в «Здоров'я» / Health Connect; незаписану можна додати дотиком. */
function HealthRow({ ride }: { ride: Ride }) {
  const mark = useHealthMark(ride.id);
  const [busy, setBusy] = useState(false);
  const done = mark === 'saved' || mark === 'other';
  async function save() {
    setBusy(true);
    try {
      const a = await syncByHand(ride);
      if (a !== 'ok') healthAlert(a);
    } catch (e) {
      Alert.alert(`Не вдалося записати в ${HEALTH.into}`, String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Pressable style={[styles.card, styles.health]} disabled={done || busy} onPress={save}>
      <Ionicons name={done ? 'heart' : 'heart-outline'} size={18} color={C.danger} />
      <Text style={styles.healthText}>
        {mark === 'saved' ? `Записано в ${HEALTH.into}`
          : mark === 'other' ? `Уже є в ${HEALTH.inside}: записала інша програма` : `Записати в ${HEALTH.into}`}
      </Text>
      {busy ? <ActivityIndicator color={C.muted} />
        : <Ionicons name={done ? 'checkmark' : 'add'} size={18} color={done ? C.accent : C.muted} />}
    </Pressable>
  );
}

function Legend() {
  return (
    <View style={styles.legend}>
      <Svg width={80} height={6}>
        <Defs>
          <LinearGradient id="lg" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={C.accent2} />
            <Stop offset="0.43" stopColor={C.accent} />
            <Stop offset="0.71" stopColor={C.warn} />
            <Stop offset="1" stopColor={C.danger} />
          </LinearGradient>
        </Defs>
        <Path d="M3 3 H77" stroke="url(#lg)" strokeWidth={6} strokeLinecap="round" />
      </Svg>
      <Text style={styles.legendText}>0 → 35+ км/год</Text>
    </View>
  );
}

function Badge({ text, delay }: { text: string; delay: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay, damping: 8, stiffness: 160, useNativeDriver: true }).start();
    const t = setTimeout(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), delay);
    return () => clearTimeout(t);
  }, [v, delay]);
  return (
    <Animated.View style={[styles.badge, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]}>
      <Ionicons name="trophy" size={14} color="#0A0B0D" />
      <Text style={styles.badgeText}>{text}</Text>
    </Animated.View>
  );
}

/** Графік швидкості по дистанції, «промальовується» зліва направо. */
function SpeedChart({ ride }: { ride: Ride }) {
  const [w, setW] = useState(0);
  const H = 120;
  const reveal = useRef(new Animated.Value(0)).current;
  const enter = useEnter(420);

  const data = useMemo(() => {
    const bins = 60;
    const sums = new Array(bins).fill(0), cnt = new Array(bins).fill(0);
    let d = 0;
    for (let i = 1; i < ride.points.length; i++) {
      const p = ride.points[i];
      if (!p.brk) d += haversine(ride.points[i - 1], p);
      const b = Math.min(bins - 1, Math.floor((d / Math.max(1, ride.distance)) * bins));
      sums[b] += kmh(p.spd); cnt[b]++;
    }
    let lastV = 0;
    return sums.map((s, i) => (cnt[i] ? (lastV = s / cnt[i]) : lastV));
  }, [ride]);

  useEffect(() => {
    if (!w) return;
    Animated.timing(reveal, { toValue: w, duration: 1200, delay: 500, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }).start();
  }, [w, reveal]);

  const max = Math.max(10, ...data);
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, H - (v / max) * (H - 10)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${w},${H} L0,${H} Z`;

  return (
    <Animated.View style={[styles.card, enter]}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>Швидкість</Text>
        <Text style={styles.cardHint}>макс. {max.toFixed(0)} км/год</Text>
      </View>
      <View style={{ height: H, marginTop: 10 }} onLayout={e => setW(e.nativeEvent.layout.width)}>
        <Animated.View style={{ width: reveal, height: H, overflow: 'hidden' }}>
          {w > 0 && (
            <Svg width={w} height={H}>
              <Defs>
                <LinearGradient id="sf" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={C.accent} stopOpacity={0.45} />
                  <Stop offset="1" stopColor={C.accent} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Path d={area} fill="url(#sf)" />
              <Path d={line} stroke={C.accent} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
            </Svg>
          )}
        </Animated.View>
      </View>
      <View style={styles.axis}>
        <Text style={styles.axisText}>0 км</Text>
        <Text style={styles.axisText}>{fmtKm(ride.distance)} км</Text>
      </View>
    </Animated.View>
  );
}

function Splits({ ride }: { ride: Ride }) {
  const grow = useRef(new Animated.Value(0)).current;
  const enter = useEnter(520);
  useEffect(() => {
    Animated.timing(grow, { toValue: 1, duration: 900, delay: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [grow]);
  if (!ride.splits.length) return null;
  const speeds = ride.splits.map(s => (s.ms > 0 ? 3600000 / s.ms : 0));
  const best = Math.max(...speeds, 0.1);
  return (
    <Animated.View style={[styles.card, enter]}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle}>Кілометри</Text>
        <Text style={styles.cardHint}>час · км/год</Text>
      </View>
      {ride.splits.map((s, i) => {
        const isBest = speeds[i] === best;
        return (
          <View key={s.km} style={styles.splitRow}>
            <Text style={styles.splitKm}>{s.km}</Text>
            <View style={styles.splitTrack}>
              <Animated.View style={[styles.splitBar, {
                backgroundColor: isBest ? C.accent : 'rgba(61,220,255,0.55)',
                width: grow.interpolate({ inputRange: [0, 1], outputRange: ['0%', `${(speeds[i] / best) * 100}%`] }),
              }]} />
            </View>
            <Text style={[styles.splitVal, isBest && { color: C.accent }]}>
              {fmtDuration(s.ms)} · {speeds[i].toFixed(1)}
            </Text>
            {isBest ? <Ionicons name="flash" size={12} color={C.accent} /> : <View style={{ width: 12 }} />}
          </View>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  mapBox: { backgroundColor: C.cardSolid },
  close: {
    position: 'absolute', left: 14, width: 40, height: 40, borderRadius: 20,
    backgroundColor: 'rgba(10,11,13,0.7)', alignItems: 'center', justifyContent: 'center',
  },
  legend: {
    position: 'absolute', right: 12, bottom: 12, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(10,11,13,0.75)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12,
  },
  legendText: { color: C.muted, fontSize: 10, fontWeight: '700' },
  pin: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 28, fontWeight: '900', marginTop: 18 },
  date: { color: C.muted, fontSize: 14, fontWeight: '600', marginTop: 4, marginBottom: 14 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.warn, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  badgeText: { color: '#0A0B0D', fontWeight: '800', fontSize: 13 },
  grid: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  card: {
    backgroundColor: C.cardSolid, borderRadius: R.md, padding: 14, marginTop: 10,
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
  cardHint: { color: C.muted, fontSize: 12, fontWeight: '600' },
  axis: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  axisText: { color: C.muted, fontSize: 11, fontWeight: '600', ...num },
  splitRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  splitKm: { color: C.muted, width: 22, fontSize: 13, fontWeight: '800', ...num },
  splitTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.05)', overflow: 'hidden' },
  splitBar: { height: 10, borderRadius: 5 },
  splitVal: { color: C.text, fontSize: 13, fontWeight: '700', width: 100, textAlign: 'right', ...num },
  health: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  healthText: { flex: 1, color: C.text, fontSize: 14, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20 },
  action: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 54, borderRadius: R.md },
  actionText: { fontSize: 16, fontWeight: '800' },
});
