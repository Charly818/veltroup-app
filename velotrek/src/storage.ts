import AsyncStorage from '@react-native-async-storage/async-storage';
import { preview, Ride, RideSummary } from './geo';
import type { MapThemeName } from './theme';

const INDEX = 'rides:index';
const SETTINGS = 'settings';

export type MapTheme = MapThemeName;
export type UserMarker = 'arrow' | 'dot';
export type Settings = {
  weight: number; autoPause: boolean; splitAlerts: boolean; mapTheme: MapTheme; userMarker: UserMarker;
  liveActivity: boolean;
};
export const DEFAULT_SETTINGS: Settings = {
  weight: 75, autoPause: true, splitAlerts: true, mapTheme: 'dark', userMarker: 'arrow', liveActivity: true,
};

type Listener = () => void;
const listeners = new Set<Listener>();
export const onRidesChanged = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => listeners.forEach(f => f());

export async function listRides(): Promise<RideSummary[]> {
  const raw = await AsyncStorage.getItem(INDEX);
  return raw ? JSON.parse(raw) : [];
}

export async function getRide(id: string): Promise<Ride | null> {
  const raw = await AsyncStorage.getItem(`ride:${id}`);
  return raw ? JSON.parse(raw) : null;
}

export async function saveRide(ride: Ride) {
  const { points, ...rest } = ride;
  const summary: RideSummary = { ...rest, preview: preview(points) };
  const list = await listRides();
  await AsyncStorage.multiSet([
    [`ride:${ride.id}`, JSON.stringify(ride)],
    [INDEX, JSON.stringify([summary, ...list.filter(r => r.id !== ride.id)])],
  ]);
  emit();
}

export async function deleteRide(id: string) {
  const list = await listRides();
  await AsyncStorage.setItem(INDEX, JSON.stringify(list.filter(r => r.id !== id)));
  await AsyncStorage.removeItem(`ride:${id}`);
  emit();
}

export async function loadSettings(): Promise<Settings> {
  const raw = await AsyncStorage.getItem(SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
}

export async function saveSettings(s: Settings) {
  await AsyncStorage.setItem(SETTINGS, JSON.stringify(s));
}
