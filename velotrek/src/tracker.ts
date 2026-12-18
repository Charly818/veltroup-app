/**
 * Запис поїздки: фоновий GPS, фільтрація шуму, автопауза, спліти по кілометрах.
 * Модуль має імпортуватися в index.ts ДО App, щоб фонове завдання було зареєстроване.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useSyncExternalStore } from 'react';
import { haversine, kmh, metFor, Pt, Ride, Split } from './geo';
import { syncLive } from './liveRide';
import { DEFAULT_SETTINGS, Settings } from './storage';

export const TASK = 'velotrek-location';
const ACTIVE_KEY = 'ride:active';

const MAX_ACCURACY = 25;   // м
const MIN_STEP = 2;        // м
const MAX_SPEED = 25;      // м/с ≈ 90 км/год — все швидше вважаємо стрибком GPS
const MOVING = 1;          // м/с — нижче вважаємо, що стоїмо
const AUTO_STOP = 0.8;     // м/с
const AUTO_GO = 1.6;       // м/с
const AUTO_DELAY = 4000;   // мс

export type Status = 'idle' | 'running' | 'paused' | 'auto';
export type Mode = 'background' | 'foreground';

export type RideState = {
  status: Status;
  mode: Mode;
  startedAt: number;
  pausedMs: number;
  pauseStartedAt: number | null;
  points: Pt[];
  version: number;
  distance: number;
  movingMs: number;
  maxSpeed: number;
  curSpeed: number;
  elevGain: number;
  altRef: number | null;
  kcal: number;
  splits: Split[];
  lastFixAt: number;
  slowSince: number | null;
  needBreak: boolean;
};

const blank = (): RideState => ({
  status: 'idle', mode: 'background', startedAt: 0, pausedMs: 0, pauseStartedAt: null,
  points: [], version: 0, distance: 0, movingMs: 0, maxSpeed: 0, curSpeed: 0,
  elevGain: 0, altRef: null, kcal: 0, splits: [], lastFixAt: 0, slowSince: null, needBreak: false,
});

let state: RideState = blank();
let settings: Settings = DEFAULT_SETTINGS;
let fgSub: Location.LocationSubscription | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;
let lastPersist = 0;

// ---------- підписки ----------
const listeners = new Set<() => void>();
const splitListeners = new Set<(s: Split, n: number) => void>();
function notify() {
  state = { ...state, version: state.version + 1 };
  listeners.forEach(l => l());
  try { syncLive(state, settings.liveActivity); } catch {}
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useRide = () => useSyncExternalStore(subscribe, () => state);
export const onSplit = (fn: (s: Split, n: number) => void) => {
  splitListeners.add(fn);
  return () => { splitListeners.delete(fn); };
};
export const setTrackerSettings = (s: Settings) => {
  settings = s;
  try { syncLive(state, s.liveActivity); } catch {}
};

export function totalMs(s: RideState, now = Date.now()) {
  if (s.status === 'idle') return 0;
  const pausing = s.pauseStartedAt ? now - s.pauseStartedAt : 0;
  return now - s.startedAt - s.pausedMs - pausing;
}

// ---------- обробка точок ----------
function ingest(locs: Location.LocationObject[]) {
  if (state.status === 'idle') return;
  const sorted = [...locs].sort((a, b) => a.timestamp - b.timestamp);

  for (const loc of sorted) {
    if (state.status === 'paused') { state.needBreak = true; continue; }
    const c = loc.coords;
    if (c.accuracy != null && c.accuracy > MAX_ACCURACY) continue;

    const rawValid = c.speed != null && c.speed >= 0;
    const fix: Pt = { lat: c.latitude, lon: c.longitude, t: loc.timestamp, alt: c.altitude ?? null, spd: 0 };
    const prev = state.needBreak ? null : state.points[state.points.length - 1];

    if (!prev) {
      if (state.points.length) fix.brk = true;
      fix.spd = rawValid ? c.speed! : 0;
      state.points.push(fix);
      state.needBreak = false;
      state.lastFixAt = Date.now();
      continue;
    }

    const d = haversine(prev, fix);
    const dt = (fix.t - prev.t) / 1000;
    if (dt <= 0) continue;
    const calc = d / dt;
    if (calc > MAX_SPEED) continue;

    const spd = rawValid ? c.speed! : calc;
    state.curSpeed = state.curSpeed * 0.35 + spd * 0.65;   // легке згладжування
    state.lastFixAt = Date.now();
    autoPauseCheck();
    if (d < MIN_STEP) continue;
    // стоїмо: «блукання» GPS у межах точності не додає дистанцію
    if (spd < MOVING && d < (c.accuracy ?? 0)) continue;

    state.distance += d;
    if (spd >= MOVING) {
      const mdt = Math.min(dt, 5);
      state.movingMs += mdt * 1000;
      state.kcal += metFor(kmh(spd)) * settings.weight * (mdt / 3600);
    }
    if (state.curSpeed > state.maxSpeed && state.curSpeed < MAX_SPEED) state.maxSpeed = state.curSpeed;

    if (fix.alt != null) {
      if (state.altRef == null) state.altRef = fix.alt;
      const diff = fix.alt - state.altRef;
      if (diff > 3) { state.elevGain += diff; state.altRef = fix.alt; }
      else if (diff < -3) state.altRef = fix.alt;
    }

    fix.spd = state.curSpeed;
    state.points.push(fix);

    while (state.distance >= (state.splits.length + 1) * 1000) {
      const used = state.splits.reduce((s, x) => s + x.ms, 0);
      const split = { km: state.splits.length + 1, ms: state.movingMs - used };
      state.splits = [...state.splits, split];
      if (settings.splitAlerts) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        splitListeners.forEach(f => f(split, split.km));
      }
    }
  }
  notify();
  persist();
}

function autoPauseCheck(now = Date.now()) {
  if (state.status !== 'running' && state.status !== 'auto') return;
  const stale = now - state.lastFixAt > 5000;
  if (stale) state.curSpeed = 0;
  if (!settings.autoPause) { if (state.status === 'auto') state.status = 'running'; return; }

  if (state.status === 'running') {
    if (state.curSpeed < AUTO_STOP) {
      state.slowSince ??= now;
      if (now - state.slowSince > AUTO_DELAY) {
        state.status = 'auto';
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      }
    } else state.slowSince = null;
  } else if (state.curSpeed > AUTO_GO) {
    state.status = 'running';
    state.slowSince = null;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data) return;
  await ready;
  ingest(data.locations);
});

// ---------- збереження активної поїздки (на випадок, якщо iOS вивантажить застосунок) ----------
function persist(force = false) {
  const now = Date.now();
  if (!force && now - lastPersist < 15000) return;
  lastPersist = now;
  AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(state)).catch(() => {});
}

export const ready: Promise<void> = (async () => {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_KEY);
    if (!raw) return;
    const saved: RideState = JSON.parse(raw);
    if (saved.status === 'idle') return;
    state = { ...blank(), ...saved, needBreak: true };
    startTicker();
    const running = state.mode === 'background'
      && await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);
    if (!running) {
      // режим міг змінитися (напр. забрали дозвіл «Завжди») — зберігаємо фактичний
      const mode = await startUpdates().catch(() => null);
      if (mode) state.mode = mode;
    }
    notify();
  } catch {}
})();

// ---------- керування ----------
const TASK_OPTS: Location.LocationTaskOptions = {
  accuracy: Location.Accuracy.BestForNavigation,
  distanceInterval: 3,
  activityType: Location.LocationActivityType.Fitness,
  pausesUpdatesAutomatically: false,
  showsBackgroundLocationIndicator: true,
  foregroundService: {
    notificationTitle: 'Velotrek записує поїздку',
    notificationBody: 'GPS-трек активний',
    notificationColor: '#C6FF3D',
  },
};

async function startUpdates(): Promise<Mode> {
  const bg = await Location.getBackgroundPermissionsAsync();
  if (bg.granted) {
    try {
      await Location.startLocationUpdatesAsync(TASK, TASK_OPTS);
      return 'background';
    } catch {}
  }
  fgSub?.remove();
  fgSub = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 3 },
    loc => ingest([loc]),
  );
  return 'foreground';
}

async function stopUpdates() {
  fgSub?.remove();
  fgSub = null;
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
  }
}

function startTicker() {
  if (ticker) clearInterval(ticker);
  ticker = setInterval(() => {
    if (state.status === 'idle') return;
    autoPauseCheck();
    notify();
  }, 1000);
}

/** Повертає null при успіху або текст помилки. */
export async function requestPermissions(): Promise<string | null> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (!fg.granted) return 'Дозвольте доступ до геолокації в Параметрах, щоб записувати поїздки.';
  await Location.requestBackgroundPermissionsAsync().catch(() => null);
  return null;
}

export async function start() {
  await ready;
  state = { ...blank(), status: 'running', startedAt: Date.now(), lastFixAt: Date.now() };
  state.mode = await startUpdates();
  startTicker();
  notify();
  persist(true);
}

export function pause() {
  if (state.status !== 'running' && state.status !== 'auto') return;
  state.status = 'paused';
  state.pauseStartedAt = Date.now();
  state.curSpeed = 0;
  state.needBreak = true;
  notify();
  persist(true);
}

export function resume() {
  if (state.status !== 'paused') return;
  state.pausedMs += Date.now() - (state.pauseStartedAt ?? Date.now());
  state.pauseStartedAt = null;
  state.status = 'running';
  state.slowSince = null;
  state.lastFixAt = Date.now();
  notify();
  persist(true);
}

/** Завершує запис і повертає поїздку (або null, якщо вона закоротка). */
export async function finish(): Promise<Ride | null> {
  const now = Date.now();
  const s = state;
  await stopUpdates();
  if (ticker) { clearInterval(ticker); ticker = null; }
  state = blank();
  notify();
  await AsyncStorage.removeItem(ACTIVE_KEY).catch(() => {});
  if (s.points.length < 2 || s.distance < 30) return null;
  return {
    id: String(s.startedAt),
    startedAt: s.startedAt,
    endedAt: now,
    distance: s.distance,
    movingMs: s.movingMs,
    totalMs: totalMs(s, now),
    maxSpeed: s.maxSpeed,
    elevGain: s.elevGain,
    kcal: s.kcal,
    splits: s.splits,
    points: s.points,
  };
}
