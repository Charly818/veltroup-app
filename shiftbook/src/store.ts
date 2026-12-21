import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { cloudInit, cloudSave } from './cloud';
import { dicts, systemLang, T } from './i18n';
import { Active, DEFAULT_SETTINGS, Rate, Settings, Shift } from './model';
import { Category, DEFAULT_CATS, guessCategory, normMerchant, OTHER_EXP, postDueSubs, Rule, Sub, Txn } from './money';

export type State = {
  loaded: boolean; shifts: Shift[]; rates: Rate[]; active: Active | null; settings: Settings;
  txns: Txn[]; cats: Category[]; rules: Rule[]; subs: Sub[]; seen: string[];
};
const KEY = 'shiftbook:v1';
let state: State = { loaded: false, shifts: [], rates: [], active: null, settings: DEFAULT_SETTINGS, txns: [], cats: DEFAULT_CATS, rules: [], subs: [], seen: [] };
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
export const getState = () => state;
export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

const fromData = (d: any): State => ({
  loaded: true, shifts: d.shifts ?? [], rates: d.rates ?? [], active: d.active ?? null, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
  txns: d.txns ?? [], cats: d.cats?.length ? d.cats : DEFAULT_CATS, rules: d.rules ?? [], subs: d.subs ?? [], seen: d.seen ?? [],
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
  postSubs();
  if (Platform.OS === 'web') {
    const remote = await cloudInit();
    if (remote && (remote.savedAt ?? 0) > localSavedAt) {
      state = fromData(remote);
      AsyncStorage.setItem(KEY, JSON.stringify(remote)).catch(() => {});
      subs.forEach(f => f());
    } else if (!remote && raw0(state)) setState(() => ({}));
  }
}
const raw0 = (s: State) => s.shifts.length > 0 || s.rates.length > 0 || s.txns.length > 0;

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

// ---- money ----
export const upsertTxn = (x: Txn) => setState(s => ({ txns: [x, ...s.txns.filter(y => y.id !== x.id)] }));
export const deleteTxn = (id: string) => setState(s => ({ txns: s.txns.filter(x => x.id !== id) }));
export const upsertCat = (c: Category) => setState(s => ({ cats: s.cats.some(x => x.id === c.id) ? s.cats.map(x => (x.id === c.id ? c : x)) : [...s.cats, c] }));
/** Deleting a category moves its operations to "other". */
export const deleteCat = (id: string) => setState(s => {
  const kind = s.cats.find(c => c.id === id)?.kind ?? 'exp';
  const to = kind === 'exp' ? OTHER_EXP : 'c_other_in';
  return {
    cats: s.cats.filter(c => c.id !== id),
    txns: s.txns.map(x => (x.catId === id ? { ...x, catId: to } : x)),
    rules: s.rules.filter(r => r.catId !== id),
    subs: s.subs.map(x => (x.catId === id ? { ...x, catId: to } : x)),
  };
});
/** Remember "merchant -> category" and re-file the other operations of that merchant that still wait for review. */
export const learnRule = (merchant: string, catId: string) => setState(s => {
  const m = normMerchant(merchant); if (!m) return {};
  return {
    rules: [{ match: m, catId }, ...s.rules.filter(r => r.match !== m)],
    txns: s.txns.map(x => (x.review && normMerchant(x.merchant) === m ? { ...x, catId, review: false } : x)),
  };
});
export const upsertSub = (x: Sub) => setState(s => ({ subs: s.subs.some(y => y.id === x.id) ? s.subs.map(y => (y.id === x.id ? x : y)) : [...s.subs, x] }));
export const deleteSub = (id: string) => setState(s => ({ subs: s.subs.filter(x => x.id !== id) }));
export function postSubs() {
  const { txns, subs } = postDueSubs(state.subs);
  if (!txns.length && subs === state.subs) return;
  const have = new Set(state.txns.map(x => x.id));
  setState(s => ({ subs, txns: [...txns.filter(x => !have.has(x.id)), ...s.txns] }));
}

export type Incoming = { id: string; amount: number; merchant: string; card?: string; ts: number; kind?: 'exp' | 'inc'; source: 'applepay' | 'notif'; origAmount?: number; origCur?: string };
/** Adds automatically captured payments (Apple Pay via Shortcuts, Android bank notifications). Idempotent by id. */
export function importIncoming(list: Incoming[]) {
  const seen = new Set(state.seen);
  const fresh = list.filter(x => !seen.has(x.id) && x.amount > 0);
  if (!fresh.length) return 0;
  setState(s => {
    const add: Txn[] = fresh.map(x => {
      const kind = x.kind ?? 'exp';
      const guess = kind === 'exp' ? guessCategory(x.merchant, s.rules, s.cats) : null;
      return {
        id: 'auto_' + x.id, ts: x.ts, amount: Math.round(x.amount * 100) / 100, kind,
        catId: guess ?? (kind === 'exp' ? OTHER_EXP : 'c_other_in'), merchant: x.merchant.trim(), note: '',
        source: x.source, card: x.card || undefined, review: kind === 'exp' && !guess,
        ...(x.origCur ? { origAmount: x.origAmount, origCur: x.origCur } : {}),
      };
    });
    return { txns: [...add, ...s.txns], seen: [...fresh.map(x => x.id), ...s.seen].slice(0, 500) };
  });
  return fresh.length;
}
export const addTxns = (list: Txn[]) => setState(s => {
  const have = new Set(s.txns.map(x => x.id));
  return { txns: [...list.filter(x => !have.has(x.id)), ...s.txns] };
});
