import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import { cloudInit, cloudSave } from './cloud';
import { dicts, systemLang, T } from './i18n';
import { Active, DEFAULT_SETTINGS, Rate, Settings, Shift } from './model';
import { Category, DEFAULT_CATS, guessCategory, normMerchant, OTHER_EXP, postDueSubs, sameSubPayment, Rule, Sub, Txn } from './money';

export type State = {
  loaded: boolean; shifts: Shift[]; rates: Rate[]; active: Active | null; settings: Settings;
  txns: Txn[]; cats: Category[]; rules: Rule[]; subs: Sub[]; seen: string[];
};
const KEY = 'shiftbook:v1';
let state: State = { loaded: false, shifts: [], rates: [], active: null, settings: DEFAULT_SETTINGS, txns: [], cats: DEFAULT_CATS, rules: [], subs: [], seen: [] };
const subs = new Set<() => void>();
/** false when the saved journal exists but could not be read: keeps it from being overwritten */
let canSave = true;

export function setState(fn: (s: State) => Partial<State>) {
  state = { ...state, ...fn(state) };
  subs.forEach(f => f());
  const { loaded, ...rest } = state;
  if (!loaded) return;
  const data = { ...rest, savedAt: Date.now() };
  if (canSave) AsyncStorage.setItem(KEY, JSON.stringify(data)).catch(() => {});
  if (Platform.OS === 'web') cloudSave(data);
}
export const getState = () => state;
export const useStore = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state);

const fromData = (d: any): State => ({
  loaded: true, shifts: d.shifts ?? [], rates: d.rates ?? [], active: d.active ?? null, settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
  txns: d.txns ?? [], cats: d.cats?.length ? d.cats : DEFAULT_CATS, rules: d.rules ?? [], subs: d.subs ?? [], seen: d.seen ?? [],
});
let localSavedAt = 0;
async function readRaw(): Promise<string | null> {
  try { return await AsyncStorage.getItem(KEY); } catch {
    await new Promise(r => setTimeout(r, 300));
    return AsyncStorage.getItem(KEY);
  }
}
/** Payments captured or a statement imported before Pro existed. */
export const usedAutomation = (s: Pick<State, 'txns' | 'seen'>) => s.seen.length > 0
  || s.txns.some(x => x.source === 'applepay' || x.source === 'notif' || x.id.startsWith('stmt_'));

/** `setUp` is passed where automation is sold (Android): is notification access or the widget already on? */
export async function load(setUp?: () => boolean) {
  let raw: string | null = null;
  try {
    raw = await readRaw();
    const d = raw ? JSON.parse(raw) : {};
    localSavedAt = d.savedAt ?? 0;
    state = fromData(d);
    if (setUp && state.settings.autoFree === undefined) {
      // a new install has no journal yet
      const autoFree = !!raw && (usedAutomation(state) || setUp());
      setState(s => ({ settings: { ...s.settings, autoFree } }));
    }
  } catch {
    // unreadable journal: never write an empty one over it
    if (raw) await AsyncStorage.setItem(KEY + ':broken', raw).catch(() => { canSave = false; });
    else canSave = false;
    state = { ...state, loaded: true };
  }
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
export const deleteRate = (id: string) => setState(s => {
  const rates = s.rates.filter(x => x.id !== id);
  // a running timer moves to a rate that still exists, otherwise it would count at zero
  return { rates, active: s.active?.rateId === id ? { ...s.active, rateId: rates[0]?.id ?? null } : s.active };
});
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
  setState(s => {
    const have = new Set(s.txns.map(x => x.id));
    let list = s.txns; const add: Txn[] = [];
    for (const p of txns) {
      if (have.has(p.id)) continue;
      // the payment is already here (captured or typed in): link it instead of adding a second one
      const real = list.find(x => !x.subId && sameSubPayment(p, x));
      if (real) list = list.map(x => (x === real ? { ...x, subId: p.subId } : x)); else add.push(p);
    }
    return { subs, txns: [...add, ...list] };
  });
}

export type Incoming = { id: string; amount: number; merchant: string; note?: string; card?: string; ts: number; kind?: 'exp' | 'inc'; source: 'applepay' | 'notif'; origAmount?: number; origCur?: string };
/**
 * Android: one payment often gives two notifications (the bank and Google Wallet), and some apps post the same one twice.
 * Notification ids are "<app>_<time>_<hash of the text>".
 */
export function isRepeatNotif(x: Incoming, others: { id: string; ts: number; amount: number; kind?: 'exp' | 'inc'; origAmount?: number; origCur?: string }[]) {
  const parts = (id: string) => id.replace(/^auto_/, '').match(/^(.+)_\d+_(-?\d+)$/);
  const p = x.source === 'notif' ? parts(x.id) : null;
  if (!p) return false;
  return others.some(o => {
    const q = parts(o.id);
    if (!q) return false;
    const dt = Math.abs(o.ts - x.ts);
    if (q[1] === p[1]) return q[2] === p[2] && dt < 60e3;
    return dt < 5 * 60e3 && (o.kind ?? 'exp') === (x.kind ?? 'exp')
      && (Math.abs(o.amount - x.amount) < 0.01 || (!!x.origCur && o.origCur === x.origCur && o.origAmount === x.origAmount));
  });
}
/** Adds automatically captured payments (Apple Pay via Shortcuts, Android bank notifications). Idempotent by id. */
export function importIncoming(list: Incoming[]) {
  const seen = new Set(state.seen);
  const recent = state.txns.filter(x => x.source === 'notif');
  const fresh: Incoming[] = [];
  for (const x of list) if (!seen.has(x.id) && x.amount > 0 && !isRepeatNotif(x, [...recent, ...fresh])) fresh.push(x);
  // the bank and the wallet report one payment: when the recorded one has no shop, take it from the other
  const noShop = (x: { merchant: string }) => !x.merchant.trim();
  const named = list.filter(x => !seen.has(x.id) && !noShop(x) && !fresh.includes(x));
  for (const x of fresh) if (noShop(x)) {
    const y = named.find(n => isRepeatNotif(n, [x]));
    if (y) { x.merchant = y.merchant; x.note = ''; }
  }
  const fill = (t: Txn) => (t.source === 'notif' && noShop(t) && t.review ? named.find(y => isRepeatNotif(y, [t])) : undefined);
  if (recent.some(fill)) setState(s => ({
    txns: s.txns.map(t => {
      const y = fill(t); if (!y) return t;
      const guess = t.review ? guessCategory(y.merchant, s.rules, s.cats) : null;
      return { ...t, merchant: y.merchant.trim(), note: '', ...(guess ? { catId: guess, review: false } : {}) };
    }),
  }));
  if (!fresh.length) return 0;
  setState(s => {
    let list = s.txns; const add: Txn[] = [];
    for (const x of fresh) {
      // a subscription already recorded this payment: put the real amount and time there
      const sub = list.find(y => !!y.subId && (y.source === 'sub' ? sameSubPayment(y, x) : Math.abs(y.ts - x.ts) < 5 * 60e3 && sameSubPayment(y, x)));
      if (sub) {
        const { origAmount: _a, origCur: _c, ...rest } = sub;
        const real: Txn = {
          ...rest, ts: x.ts, amount: Math.round(x.amount * 100) / 100, source: x.source, card: x.card || undefined,
          ...(x.origCur ? { origAmount: x.origAmount, origCur: x.origCur } : {}),
        };
        list = list.map(y => (y === sub ? real : y));
        continue;
      }
      const kind = x.kind ?? 'exp';
      const guess = kind === 'exp' ? guessCategory(x.merchant, s.rules, s.cats) : null;
      add.push({
        id: 'auto_' + x.id, ts: x.ts, amount: Math.round(x.amount * 100) / 100, kind,
        catId: guess ?? (kind === 'exp' ? OTHER_EXP : 'c_other_in'), merchant: x.merchant.trim(), note: x.note ?? '',
        source: x.source, card: x.card || undefined, review: kind === 'exp' && !guess,
        ...(x.origCur ? { origAmount: x.origAmount, origCur: x.origCur } : {}),
      });
    }
    return { txns: [...add, ...list], seen: [...fresh.map(x => x.id), ...s.seen].slice(0, 500) };
  });
  return fresh.length;
}
export const addTxns = (list: Txn[]) => setState(s => {
  const have = new Set(s.txns.map(x => x.id));
  return { txns: [...list.filter(x => !have.has(x.id)), ...s.txns] };
});
