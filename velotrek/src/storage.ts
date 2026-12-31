import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { consistent, preview, Ride, RideSummary } from './geo';
import type { MapThemeName } from './theme';

const INDEX = 'rides:index';
const SETTINGS = 'settings';

export type MapTheme = MapThemeName;
export type UserMarker = 'arrow' | 'dot';
export type Settings = {
  weight: number; autoPause: boolean; splitAlerts: boolean; mapTheme: MapTheme; userMarker: UserMarker;
  liveActivity: boolean; health: boolean;
};
export const DEFAULT_SETTINGS: Settings = {
  weight: 75, autoPause: true, splitAlerts: true, mapTheme: 'dark', userMarker: 'arrow', liveActivity: true,
  health: true,
};

type Listener = () => void;
const listeners = new Set<Listener>();
export const onRidesChanged = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => listeners.forEach(f => f());

export async function listRides(): Promise<RideSummary[]> {
  const raw = await AsyncStorage.getItem(INDEX);
  return raw ? (JSON.parse(raw) as RideSummary[]).map(consistent) : [];
}

// Самі треки лежать у файлах: на Android AsyncStorage вміщує лише 6 МБ загалом
// і не читає записи понад ~2 МБ, тож довгі поїздки там губилися б.
const ridesDir = () => new Directory(Paths.document, 'rides');
const rideFile = (id: string) => new File(ridesDir(), `${id}.json`);

/** Пише через тимчасовий файл, щоб збій посеред запису не зіпсував попередню версію. */
export async function writeFileSafe(dir: Directory, name: string, text: string) {
  dir.create({ intermediates: true, idempotent: true });
  const tmp = new File(dir, `${name}.tmp`);
  if (!tmp.exists) tmp.create();
  await tmp.write(text);
  await tmp.move(new File(dir, name), { overwrite: true });
}

const round = (v: number, digits: number) => { const k = 10 ** digits; return Math.round(v * k) / k; };
const rideJson = (ride: Ride) => JSON.stringify({
  ...ride,
  points: ride.points.map(p => ({
    ...p, lat: round(p.lat, 7), lon: round(p.lon, 7), spd: round(p.spd, 2), alt: p.alt == null ? null : round(p.alt, 1),
  })),
});

export const rideSaved = (id: string) => rideFile(id).exists;

export async function getRide(id: string): Promise<Ride | null> {
  const f = rideFile(id);
  if (f.exists) return consistent<Ride>(JSON.parse(await f.text()));
  const raw = await AsyncStorage.getItem(`ride:${id}`);
  return raw ? consistent<Ride>(JSON.parse(raw)) : null;
}

/** Переносить треки старих версій з AsyncStorage у файли (звільняє його ліміт). */
export async function migrateRides() {
  for (const { id } of await listRides()) {
    try {
      const raw = await AsyncStorage.getItem(`ride:${id}`);
      if (!raw) continue;
      if (!rideFile(id).exists) await writeFileSafe(ridesDir(), `${id}.json`, raw);
      await AsyncStorage.removeItem(`ride:${id}`);
    } catch {}
  }
}

export async function saveRide(ride: Ride) {
  const { points, ...rest } = ride;
  const summary: RideSummary = { ...rest, preview: preview(points) };
  const list = await listRides();
  await writeFileSafe(ridesDir(), `${ride.id}.json`, rideJson(ride));
  try {
    await AsyncStorage.setItem(INDEX, JSON.stringify([summary, ...list.filter(r => r.id !== ride.id)]));
  } catch (e) {
    // без запису в списку поїздка не збережена: чернетка має відновитися після перезапуску
    try { rideFile(ride.id).delete(); } catch {}
    throw e;
  }
  emit();
}

export async function deleteRide(id: string) {
  const list = await listRides();
  await AsyncStorage.setItem(INDEX, JSON.stringify(list.filter(r => r.id !== id)));
  await AsyncStorage.removeItem(`ride:${id}`);
  const f = rideFile(id);
  if (f.exists) f.delete();
  emit();
}

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem(SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
}

export async function saveSettings(s: Settings) {
  await AsyncStorage.setItem(SETTINGS, JSON.stringify(s));
}
