import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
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
  if (loaded) AsyncStorage.setItem(KEY, JSON.stringify(rest)).catch(() => {});
}
export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

export async function load() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const d = raw ? JSON.parse(raw) : {};
    state = { loaded: true, shifts: d.shifts ?? [], rates: d.rates ?? [], active: d.active ?? null, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) } };
  } catch { state = { ...state, loaded: true }; }
  subs.forEach(f => f());
}

export const useT = (): T => {
  const s = useStore().settings;
  return dicts[s.lang === 'auto' ? systemLang() : s.lang];
};

export const upsertShift = (sh: Shift) => setState(s => ({ shifts: [sh, ...s.shifts.filter(x => x.id !== sh.id)] }));
export const deleteShift = (id: string) => setState(s => ({ shifts: s.shifts.filter(x => x.id !== id) }));
export const upsertRate = (r: Rate) => setState(s => ({ rates: s.rates.some(x => x.id === r.id) ? s.rates.map(x => (x.id === r.id ? r : x)) : [...s.rates, r] }));
export const deleteRate = (id: string) => setState(s => ({ rates: s.rates.filter(x => x.id !== id) }));
export const updateSettings = (p: Partial<Settings>) => setState(s => ({ settings: { ...s.settings, ...p } }));
