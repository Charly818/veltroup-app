/**
 * Синхронізація Live Activity з трекером.
 * Нічого з expo-widgets не завантажується на старті застосунку: модуль віджета
 * підтягується лише під час першої поїздки. Будь-яка помилка тут ігнорується —
 * запис поїздки від Live Activity не залежить.
 */
import { Platform } from 'react-native';
import type { LiveActivity } from 'expo-widgets';
import type { RideActivityProps } from './live/RideActivity';

type RideLike = {
  status: 'idle' | 'running' | 'paused' | 'auto';
  startedAt: number;
  pausedMs: number;
  pauseStartedAt: number | null;
  curSpeed: number;
  distance: number;
};

const MIN_INTERVAL = 5000;
const BOOT = Date.now();

let activity: LiveActivity<RideActivityProps> | null = null;
let lastUpdate = 0;
let lastPaused = false;
let busy = false;
let wanted = false;
let failed = false;
let retryAt = 0;

type Factory = {
  start: (p: RideActivityProps) => LiveActivity<RideActivityProps>;
  getInstances: () => LiveActivity<RideActivityProps>[];
};
function factory(): Factory | null {
  try {
    // лінивий імпорт — лише тут, ніколи на старті
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./live/RideActivity').default as Factory;
  } catch {
    failed = true;
    return null;
  }
}

function props(s: RideLike): RideActivityProps {
  const paused = s.status === 'paused';
  return {
    speedKmh: Math.max(0, s.curSpeed * 3.6),
    distanceKm: s.distance / 1000,
    timerStart: s.startedAt + s.pausedMs,
    pausedAt: paused ? s.pauseStartedAt ?? Date.now() : 0,
    paused,
  };
}

/** Викликається трекером на кожну зміну стану. Нічого не блокує. */
export function syncLive(s: RideLike, enabled: boolean) {
  const want = enabled && s.status !== 'idle';
  wanted = want;
  if (Platform.OS !== 'ios' || failed || busy) return;
  if (!want) {
    retryAt = 0;
    if (activity) void endLive();
    return;
  }
  const paused = s.status === 'paused';
  const now = Date.now();
  // не чіпаємо віджети в перші секунди після запуску (напр. коли відновлюється перервана поїздка)
  if (!activity && now - BOOT < 5000) return;
  if (activity) {
    if (paused === lastPaused && now - lastUpdate < MIN_INTERVAL) return;
    lastUpdate = now;
    lastPaused = paused;
    activity.update(props(s)).catch(() => {});
    return;
  }
  if (now < retryAt) return;
  void startLive(s);
}

async function startLive(s: RideLike) {
  busy = true;
  try {
    const f = factory();
    if (!f) return;
    // прибираємо «осиротілі» активності (напр. після перезапуску застосунку)
    for (const old of f.getInstances()) await old.end('immediate').catch(() => {});
    activity = f.start(props(s));
    lastUpdate = Date.now();
    lastPaused = s.status === 'paused';
  } catch {
    // напр. Live Activities вимкнені в Параметрах — просто не показуємо
    activity = null;
    retryAt = Date.now() + 60000; // не пробувати щосекунди
  } finally {
    busy = false;
  }
  // поїздку завершили, поки активність запускалася
  if (!wanted) await endLive();
}

export async function endLive() {
  const a = activity;
  activity = null;
  if (!a) return;
  try { await a.end('immediate'); } catch {}
}
