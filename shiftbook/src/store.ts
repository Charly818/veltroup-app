import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { cloudInit, cloudSave } from './cloud';
import { dicts, systemLang, T } from './i18n';
import { Active, DEFAULT_SETTINGS, Rate, Settings, Shift } from './model';

export type State = { loaded: boolean; shifts: Shift[]; rates: Rate[]; active: Active | null; settings: Settings };
const KEY = 'shiftbook:v1';
let state: State = { loaded: false, shifts: [], rates: [], active: null, settings: DEFAULT_SETTINGS };
const subs = new Set<() => void>();

export function setState(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) };
  subs.forEach(f => f());
  const { loaded, ...rest } = state;
  if (!loaded) return;
  const data = { ...rest, savedAt: Date.now() };
  AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
  if (Platform.OS === 'web') cloudSave(data);
}
export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

const fromData = (d: any): State => ({
  loaded: true, shifts: d.shifts ?? [], rates: d.rates ?? [], active: d.active ?? null, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
});
let localSavedAt = 0;
export async function load() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const d = raw ? JSON.parse(raw) : {};
    localSavedAt = d.savedAt ?? 0;
    state = fromData(d);
  } catch { state = { ...state, loaded: true }; }
  subs.forEach(f => f());
  if (Platform.OS === 'web') {
    const remote = await cloudInit();
    if (remote && (remote.savedAt ?? 0) > localSavedAt) {
      state = fromData(remote);
      AsyncStorage.setItem(KEY, JSON.stringify(remote)).catch(() => {});
      subs.forEach(f => f());
    } else if (!remote && raw0(state)) setState(() => ({}));
  }
}
const raw0 = (s: State) => s.shifts.length > 0 || s.rates.length > 0;

export const useT = (): T => {
  const s = useStore().settings;
  return dicts[s.lang === 'auto' ? systemLang() : s.lang];
};

export const upsertShift = (sh: Shift) => setState(s => ({ shifts: [sh, ...s.shifts.filter(x => x.id !== sh.id)] }));
export const deleteShift = (id: string) => setState(s => ({ shifts: s.shifts.filter(x => x.id !== id) }));
export const upsertRate = (r: Rate) => setState(s => ({ rates: s.rates.some(x => x.id === r.id) ? s.rates.map(x => (x.id === r.id ? r : x)) : [...s.rates, r] }));
export const deleteRate = (id: string) => setState(s => ({ rates: s.rates.filter(x => x.id !== id) }));
export const updateSettings = (p: Partial<Settings>) => setState(s => ({ settings: { ...s.settings, ...p } }));
export const getT = (): T => dicts[state.settings.lang === 'auto' ? systemLang() : state.settings.lang];
