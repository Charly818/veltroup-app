import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Alert, Animated, LayoutAnimation, PanResponder, Platform, Pressable, StyleSheet, Text, View,
} from 'react-native';
import { MapView, MapViewRef } from '../map';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePulse } from '../components/anim';
import { HoldButton, RoundButton, StartButton } from '../components/Buttons';
import { SpeedGauge } from '../components/SpeedGauge';
import { StatTile } from '../components/StatTile';
import { Toast, ToastMsg } from '../components/Toast';
import { SpeedTrack } from '../components/Track';
import { UserArrow } from '../components/UserArrow';
import { fmtDuration, fmtKm, kmh, Ride } from '../geo';
import { MapTheme, UserMarker } from '../storage';
import { C, mapThemeProps, num, R } from '../theme';
import { useMyLocation } from '../useMyLocation';
import {
  finish, onSplit, pause, requestPermissions, resume, start, totalMs, useRide,
} from '../tracker';

// Apple Maps (react-native-maps на iOS) ігнорує `zoom` у камері, розуміє лише висоту в метрах.
// ~900 м ≈ zoom 16 — видно вулиці навколо.
const CLOSE = Platform.OS === 'ios' ? { altitude: 900 } : { zoom: 16 };
const PANEL_KEY = 'ride:panelCollapsed';

type Props = {
  onFinished: (r: Ride) => void; week: { km: number; rides: number }; bottomInset: number;
  mapTheme: MapTheme; userMarker: UserMarker;
};

export function RideScreen({ onFinished, week, bottomInset, mapTheme, userMarker }: Props) {
  const ride = useRide();
  const insets = useSafeAreaInsets();
  const map = useRef<MapViewRef>(null);
  const [follow, setFollow] = useState(true);
  const [dotAcc, setDotAcc] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const active = ride.status !== 'idle';

  // панель під час поїздки можна згорнути до компактної смужки, щоб бачити карту
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(PANEL_KEY).then(v => v === '1' && setCollapsed(true)).catch(() => {});
  }, []);
  const setPanel = (c: boolean) => {
    if (c === collapsedRef.current) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(260, 'easeInEaseOut', 'opacity'));
    Haptics.selectionAsync();
    setCollapsed(c);
    AsyncStorage.setItem(PANEL_KEY, c ? '1' : '0').catch(() => {});
  };
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const setPanelRef = useRef(setPanel);
  setPanelRef.current = setPanel;
  // свайп униз — згорнути, угору — розгорнути; тап по ручці — перемкнути
  const drag = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 18 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 24) setPanelRef.current(true);
      else if (g.dy < -24) setPanelRef.current(false);
    },
  })).current;
  const small = active && collapsed;

  // власна стрілка замість системної крапки
  const arrow = userMarker === 'arrow';
  // MapLibre на Android не повідомляє позицію крапки, тож стежимо самі й у режимі «Кружечок»
  const own = arrow || Platform.OS === 'android';
  const me = useMyLocation(own, active);
  const [camHeading, setCamHeading] = useState(0);
  const acc = own ? me?.acc ?? null : dotAcc;

  // стеження камерою за стрілкою (системне followsUserLocation працює лише з крапкою)
  const zoomed = useRef(false);
  const lat = me?.lat, lon = me?.lon;
  useEffect(() => {
    if (!own || !follow || lat == null || lon == null) return;
    const center = { latitude: lat, longitude: lon };
    map.current?.animateCamera(zoomed.current ? { center } : { center, ...CLOSE }, { duration: 500 });
    zoomed.current = true;
  }, [own, follow, lat, lon, small, active]);

  // зі звичайною крапкою: перший раз наближаємо до себе, а не лишаємо карту на всю країну
  const dotZoomed = useRef(false);
  const onUserLoc = (c?: { latitude: number; longitude: number }) => {
    if (own || dotZoomed.current || !c) return;
    dotZoomed.current = true;
    map.current?.animateCamera({ center: { latitude: c.latitude, longitude: c.longitude }, ...CLOSE }, { duration: 600 });
  };

  // плавна зміна розкладки панелі між станами
  const prevStatus = useRef(ride.status);
  useEffect(() => {
    if ((prevStatus.current === 'idle') !== (ride.status === 'idle')) {
      LayoutAnimation.configureNext(LayoutAnimation.create(380, 'easeInEaseOut', 'opacity'));
    }
    prevStatus.current = ride.status;
  }, [ride.status]);

  // екран не гасне під час запису
  useEffect(() => {
    if (active) activateKeepAwakeAsync('ride').catch(() => {});
    else deactivateKeepAwake('ride').catch(() => {});
  }, [active]);

  useEffect(() => onSplit((s, n) => {
    const pace = s.ms > 0 ? (3600000 / s.ms).toFixed(1) : '—';
    setToast({ id: Date.now(), title: `Кілометр ${n}`, sub: `${fmtDuration(s.ms)} · ${pace} км/год` });
  }), []);

  const starting = useRef(false);
  async function onStart() {
    if (starting.current) return; // подвійне натискання під час відліку
    starting.current = true;
    try {
      const err = await requestPermissions();
      if (err) { Alert.alert('Немає доступу до GPS', err); return; }
      setFollow(true);
      for (const n of [3, 2, 1]) {
        setCountdown(n);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid);
        await new Promise(r => setTimeout(r, 850));
      }
      setCountdown(null);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await start();
    } catch {
      Alert.alert('Не вдалося почати запис', 'Перевірте, чи ввімкнено геолокацію, і спробуйте ще раз.');
    } finally {
      setCountdown(null);
      starting.current = false;
    }
  }

  async function onStop() {
    const r = await finish();
    if (r) onFinished(r);
    else Alert.alert('Поїздку не збережено', 'Вона була закороткою: менше 30 метрів.');
  }

  const recenter = () => {
    setFollow(true);
    // наближення зробить ефект стеження: дві анімації підряд перебивали б одна одну
    if (me) { zoomed.current = false; return; }
    const last = ride.points[ride.points.length - 1];
    if (last) map.current?.animateCamera({ center: { latitude: last.lat, longitude: last.lon }, ...CLOSE }, { duration: 600 });
  };

  const t = totalMs(ride);
  const avg = ride.movingMs > 0 ? kmh(ride.distance / (ride.movingMs / 1000)) : 0;

  return (
    <View style={styles.root}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        showsUserLocation={!arrow}
        followsUserLocation={follow && !own}
        {...mapThemeProps(mapTheme)}
        showsCompass={false}
        {...(Platform.OS === 'android' ? { attributionPosition: { top: insets.top + 56, left: 16 } } : {})}
        showsPointsOfInterests={false}
        onPanDrag={() => follow && setFollow(false)}
        onUserLocationChange={e => {
          const a = e.nativeEvent.coordinate?.accuracy;
          if (a != null) setDotAcc(a);
          onUserLoc(e.nativeEvent.coordinate);
        }}
        onRegionChangeComplete={() => {
          if (arrow) map.current?.getCamera().then(c => setCamHeading(c.heading ?? 0)).catch(() => {});
        }}
        mapPadding={{ top: 0, left: 0, right: 0, bottom: !active ? 230 : small ? 130 : 420 }}
      >
        <SpeedTrack points={ride.points} version={ride.points.length} />
        {arrow && me && <UserArrow loc={me} mapHeading={camHeading} />}
      </MapView>

      <LinearGradient colors={['rgba(10,11,13,0.9)', 'rgba(10,11,13,0)']} style={[styles.topFade, { height: insets.top + 80 }]}
        pointerEvents="none" />

      <View style={[styles.topBar, { top: insets.top + 6 }]}>
        <StatusPill status={ride.status} acc={acc} mode={ride.mode} />
        {!follow && (
          <Pressable onPress={recenter}>
            <BlurView intensity={30} tint="dark" style={styles.iconBtn}>
              <Ionicons name="navigate" size={20} color={C.accent} />
            </BlurView>
          </Pressable>
        )}
      </View>

      <Toast msg={toast} />

      <BlurView intensity={50} tint="dark" style={[styles.sheet, { paddingBottom: bottomInset + (small ? 10 : 14) }]}
        {...(active ? drag.panHandlers : {})}>
        <View>
          <Pressable onPress={() => active && setPanel(!collapsed)} hitSlop={{ top: 10, bottom: 6 }}
            accessibilityRole="button" accessibilityLabel={collapsed ? 'Розгорнути панель' : 'Згорнути панель'}
            style={styles.grabberHit}>
            <View style={styles.grabber} />
            {active && <Ionicons name={collapsed ? 'chevron-up' : 'chevron-down'} size={16} color={C.dim}
              style={styles.chev} />}
          </Pressable>
          {small && (
            <View style={styles.mini}>
              <Pressable style={styles.miniStats} onPress={() => setPanel(false)}>
                <View style={styles.miniCell}>
                  <Text style={[styles.miniVal, { color: ride.status === 'running' ? C.accent : C.muted }]}>
                    {kmh(ride.curSpeed).toFixed(1)}
                  </Text>
                  <Text style={styles.miniLbl}>км/год</Text>
                </View>
                <View style={styles.miniCell}>
                  <Text style={styles.miniVal}>{fmtKm(ride.distance)}</Text>
                  <Text style={styles.miniLbl}>км</Text>
                </View>
                <View style={styles.miniCell}>
                  <Text style={styles.miniVal}>{fmtDuration(ride.movingMs)}</Text>
                  <Text style={styles.miniLbl}>час руху</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); ride.status === 'paused' ? resume() : pause(); }}
                style={[styles.miniBtn, ride.status === 'paused' && { backgroundColor: C.accent }]}
                accessibilityLabel={ride.status === 'paused' ? 'Далі' : 'Пауза'}>
                <Ionicons name={ride.status === 'paused' ? 'play' : 'pause'} size={22}
                  color={ride.status === 'paused' ? '#0A0B0D' : C.text} />
              </Pressable>
            </View>
          )}
        </View>
        {small ? null : !active ? (
          <View style={styles.idle}>
            <View style={{ flex: 1 }}>
              <Text style={styles.hello}>{greeting()}</Text>
              <Text style={styles.week}>
                Цього тижня <Text style={styles.weekNum}>{week.km.toFixed(1)} км</Text>
              </Text>
              <Text style={styles.weekSub}>
                {week.rides ? `${week.rides} ${plural(week.rides, 'поїздка', 'поїздки', 'поїздок')}` : 'Час для першої поїздки'}
              </Text>
            </View>
            <StartButton onPress={onStart} />
          </View>
        ) : (
          <>
            <View style={{ alignItems: 'center', marginTop: -6 }}>
              <SpeedGauge speed={kmh(ride.curSpeed)} max={kmh(ride.maxSpeed)} size={220}
                dim={ride.status !== 'running'} />
            </View>
            <View style={styles.grid}>
              <StatTile icon="map" label="Дистанція" value={fmtKm(ride.distance)} unit="км" delay={0} big />
              <StatTile icon="time" label="Час руху" value={fmtDuration(ride.movingMs)} delay={50} big
                color={C.accent2} />
            </View>
            <View style={styles.grid}>
              <StatTile icon="speedometer" label="Сер." value={avg.toFixed(1)} delay={100} color={C.accent2} />
              <StatTile icon="flash" label="Макс." value={kmh(ride.maxSpeed).toFixed(1)} delay={150} color={C.danger} />
              <StatTile icon="trending-up" label="Набір" value={Math.round(ride.elevGain).toString()} unit="м" delay={200}
                color={C.warn} />
              <StatTile icon="flame" label="Ккал" value={Math.round(ride.kcal).toString()} delay={250} color={C.warn} />
            </View>
            <Text style={styles.total}>Загальний час {fmtDuration(t)}</Text>
            <View style={styles.controls}>
              {ride.status === 'paused'
                ? <RoundButton icon="play" label="Далі" onPress={resume} color={C.accent} fg="#0A0B0D" />
                : <RoundButton icon="pause" label="Пауза" onPress={pause} />}
              <HoldButton label="Утримуйте — фініш" onDone={onStop} />
            </View>
          </>
        )}
      </BlurView>

      {countdown !== null && <Countdown n={countdown} />}
    </View>
  );
}

function StatusPill({ status, acc, mode }: { status: string; acc: number | null; mode: string }) {
  const pulse = usePulse(status === 'running', 1200);
  const gpsColor = acc == null ? C.dim : acc <= 10 ? C.accent : acc <= 25 ? C.warn : C.danger;
  const map: Record<string, [string, string]> = {
    idle: ['Готовий', gpsColor], running: ['Запис', C.danger], auto: ['Автопауза', C.warn], paused: ['Пауза', C.warn],
  };
  const [label, color] = map[status];
  return (
    <BlurView intensity={30} tint="dark" style={styles.pill}>
      <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={[styles.dot, { backgroundColor: color, position: 'absolute',
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }]} />
        <View style={[styles.dot, { backgroundColor: color }]} />
      </View>
      <Text style={styles.pillText}>{label}</Text>
      <Text style={styles.pillSub}>
        {acc != null ? `GPS ±${Math.round(acc)} м` : 'Пошук GPS…'}
        {status !== 'idle' && mode === 'foreground' ? ' · лише з увімк. екраном' : ''}
      </Text>
    </BlurView>
  );
}

function Countdown({ n }: { n: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    Animated.spring(v, { toValue: 1, useNativeDriver: true, damping: 9, stiffness: 180 }).start();
  }, [n, v]);
  return (
    <View style={[StyleSheet.absoluteFill, styles.cdWrap]} pointerEvents="none">
      <BlurView intensity={25} tint="dark" style={StyleSheet.absoluteFill} />
      <Animated.Text style={[styles.cd, {
        color: n === 0 ? C.accent : C.text,
        opacity: v,
        transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [2.2, 1] }) }],
      }]}>
        {n}
      </Animated.Text>
    </View>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Доброї ночі' : h < 12 ? 'Доброго ранку' : h < 18 ? 'Доброго дня' : 'Доброго вечора';
}
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  topFade: { position: 'absolute', top: 0, left: 0, right: 0 },
  topBar: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10,
    borderRadius: 22, overflow: 'hidden', backgroundColor: 'rgba(20,22,26,0.55)',
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  pillText: { color: C.text, fontWeight: '800', fontSize: 14 },
  pillSub: { color: C.muted, fontWeight: '600', fontSize: 12, ...num },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
    backgroundColor: 'rgba(20,22,26,0.55)', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 8,
    borderTopLeftRadius: R.xl, borderTopRightRadius: R.xl, overflow: 'hidden',
    backgroundColor: 'rgba(12,13,16,0.72)', borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  grabberHit: { alignSelf: 'stretch', alignItems: 'center', paddingBottom: 10 },
  grabber: { width: 38, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)' },
  chev: { position: 'absolute', right: 4, top: -6 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 2 },
  miniStats: { flex: 1, flexDirection: 'row', justifyContent: 'space-between' },
  miniCell: { flex: 1, alignItems: 'center' },
  miniVal: { color: C.text, fontSize: 22, fontWeight: '800', ...num },
  miniLbl: { color: C.muted, fontSize: 11, fontWeight: '600', marginTop: 1 },
  miniBtn: {
    width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  idle: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, paddingLeft: 6 },
  hello: { color: C.muted, fontSize: 15, fontWeight: '600' },
  week: { color: C.text, fontSize: 22, fontWeight: '700', marginTop: 4 },
  weekNum: { color: C.accent, fontWeight: '900', ...num },
  weekSub: { color: C.muted, fontSize: 13, marginTop: 4 },
  grid: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  total: { color: C.muted, textAlign: 'center', fontSize: 12, fontWeight: '600', marginVertical: 4, ...num },
  controls: { flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'flex-start', marginTop: 8 },
  cdWrap: { alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  cd: { fontSize: 120, fontWeight: '900', letterSpacing: -3 },
});
