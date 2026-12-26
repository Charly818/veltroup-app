export type RateStep = { from: string; amount: number; unitPrice?: number }; // from = YYYY-MM-DD
export type Rate = { id: string; name: string; color: string; history: RateStep[]; unit?: string };
export type Shift = {
  id: string; start: number; end: number;
  /** minutes; the timer saves a fraction, so breaks count to the second */
  breakMin: number;
  rateId: string | null; note: string; extra: number; units?: number;
};
export type Active = { start: number; rateId: string | null; note: string; breakMs: number; breakStart: number | null;
  /** when the timer was last started, paused or resumed */
  mark?: number;
};
export type Settings = {
  currency: string; lang: 'auto' | 'uk' | 'en';
  otEnabled: boolean; otAfter: number; otMult: number;
  weekendEnabled: boolean; weekendMult: number;
  rounding: number; goal: number; timer: boolean;
  budget: number; moneyShifts: boolean; autoCardHidden?: boolean;
  /** piecework shifts: show units instead of hours in the calendar and shift lists */
  unitsView: boolean;
  /** Android: used automation before it became a part of Pro, so it stays free. Decided once, on the first start of 1.2.0. */
  autoFree?: boolean;
};
export const DEFAULT_SETTINGS: Settings = {
  currency: '₴', lang: 'auto', otEnabled: false, otAfter: 8, otMult: 1.5,
  weekendEnabled: false, weekendMult: 1.5, rounding: 0, goal: 0, timer: false,
  budget: 0, moneyShifts: true, unitsView: true,
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const p2 = (n: number) => (n < 10 ? '0' : '') + n;
export const dayKey = (ms: number | Date) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const hhmm = (ms: number) => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
export const startOfDay = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const startOfWeek = (ms: number) => { const d = new Date(startOfDay(ms)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
export const startOfMonth = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); };
export const addDays = (ms: number, n: number) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
export const addMonths = (ms: number, n: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); };

export function rateStep(rate: Rate | undefined, key: string): RateStep | null {
  if (!rate || !rate.history.length) return null;
  const sorted = [...rate.history].sort((a, b) => a.from.localeCompare(b.from));
  let st = sorted[0]; // shifts before the first step use the first known step
  for (const s of sorted) if (s.from <= key) st = s;
  return st;
}
export const rateAmount = (rate: Rate | undefined, key: string) => rateStep(rate, key)?.amount ?? 0;
export const unitPriceAt = (rate: Rate | undefined, key: string) => rateStep(rate, key)?.unitPrice ?? 0;
export const currentUnitPrice = (rate: Rate) => unitPriceAt(rate, dayKey(Date.now()));
export const hasUnits = (rate?: Rate) => !!rate && (!!rate.unit || rate.history.some(h => (h.unitPrice ?? 0) > 0));
export const currentAmount = (rate: Rate) => rateAmount(rate, dayKey(Date.now()));

export function workedHours(s: { start: number; end: number; breakMin: number }, rounding = 0): number {
  let min = Math.max(0, (s.end - s.start) / 60000 - s.breakMin);
  if (rounding > 0) min = Math.round(min / rounding) * rounding;
  return min / 60;
}

// ---- timer ----
export const startTimer = (now: number, rateId: string | null): Active => ({ start: now, rateId, note: '', breakMs: 0, breakStart: null, mark: now });
export const toggleBreak = (a: Active, now: number): Active => (a.breakStart
  ? { ...a, breakMs: a.breakMs + Math.max(0, now - a.breakStart), breakStart: null, mark: now }
  : { ...a, breakStart: now, mark: now });
/**
 * Time on the clock without breaks. The screen passes the time of its last tick, which can be older than the last
 * pause or resume: counting from it would show less time than before the break.
 */
export function workedMs(a: Active, tick: number): number {
  const now = Math.max(tick, a.mark ?? a.breakStart ?? a.start);
  return Math.max(0, (a.breakStart ?? now) - a.start - a.breakMs);
}
/** The finished shift, or null for a timer that ran less than a minute. */
export function finishTimer(a: Active, now: number, id: string): Shift | null {
  if (now - a.start < 60000) return null;
  return { id, start: a.start, end: now, breakMin: (now - a.start - workedMs(a, now)) / 60000, rateId: a.rateId, note: a.note, extra: 0 };
}

// ---- shift editor ----
/** Break in the minutes field: whole minutes, or one decimal after a timer. */
export const breakText = (min: number) => String(Math.round(min * 10) / 10);
/** An untouched field keeps the exact break of the timer. */
export const breakFromText = (text: string, saved?: number) => (saved !== undefined && text === breakText(saved) ? saved : parseNum(text));
/** End time keeps the start date; if it is earlier than the start, the shift goes past midnight. An untouched shift keeps its seconds. */
export function shiftEnd(start: number, end: number, saved?: { start: number; end: number }): number {
  if (saved && saved.start === start && saved.end === end) return end;
  const e = new Date(start), picked = new Date(end);
  e.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
  return e.getTime() <= start ? addDays(e.getTime(), 1) : e.getTime();
}

export type Calc = { hours: number; otHours: number; perHour: number; unitPrice: number; units: number; unitPay: number; pay: number };

/** Earnings for every shift; overtime is counted per calendar day (by shift start), in time order. */
export function calcAll(shifts: Shift[], rates: Rate[], st: Settings): Map<string, Calc> {
  const byId = new Map(rates.map(r => [r.id, r]));
  const out = new Map<string, Calc>();
  const dayHours = new Map<string, number>();
  for (const s of [...shifts].sort((a, b) => a.start - b.start)) {
    const key = dayKey(s.start);
    const hours = workedHours(s, st.rounding);
    const rate = s.rateId ? byId.get(s.rateId) : undefined;
    const perHour = rateAmount(rate, key);
    const unitPrice = unitPriceAt(rate, key);
    const units = s.units || 0;
    const unitPay = units * unitPrice;
    const wd = new Date(s.start).getDay();
    const base = st.weekendEnabled && (wd === 0 || wd === 6) ? st.weekendMult : 1;
    let otHours = 0;
    if (st.otEnabled) {
      const before = dayHours.get(key) ?? 0;
      otHours = Math.max(0, before + hours - st.otAfter) - Math.max(0, before - st.otAfter);
    }
    dayHours.set(key, (dayHours.get(key) ?? 0) + hours);
    const pay = (hours - otHours) * perHour * base + otHours * perHour * Math.max(base, st.otMult) + unitPay + (s.extra || 0);
    out.set(s.id, { hours, otHours, perHour, unitPrice, units, unitPay, pay });
  }
  return out;
}

export type Totals = { hours: number; otHours: number; pay: number; count: number; units: number };
export function totals(shifts: Shift[], calc: Map<string, Calc>, from: number, to: number): Totals {
  const t = { hours: 0, otHours: 0, pay: 0, count: 0, units: 0 };
  for (const s of shifts) {
    if (s.start < from || s.start >= to) continue;
    const c = calc.get(s.id); if (!c) continue;
    t.hours += c.hours; t.otHours += c.otHours; t.pay += c.pay; t.count++; t.units += c.units;
  }
  return t;
}

export function fmtMoney(n: number, cur: string, round = false): string {
  n = round ? Math.round(n) : Math.round(n * 100) / 100;
  const neg = n < 0; n = Math.abs(n);
  const whole = Math.floor(n + 1e-9);
  const cents = Math.round((n - whole) * 100);
  const w = (cents === 100 ? whole + 1 : whole).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const c = cents === 100 ? 0 : cents;
  const body = c ? `${w},${p2(c)}` : w;
  return `${neg ? '−' : ''}${body} ${cur}`;
}
export const fmtDur = (hours: number, h: string, m: string) => {
  const total = Math.round(hours * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  if (!hh) return `${mm} ${m}`;
  return mm ? `${hh} ${h} ${mm} ${m}` : `${hh} ${h}`;
};
export const fmtBreak = (min: number, m: string, s: string) => {
  const sec = Math.round(min * 60);
  return sec < 60 ? `${sec} ${s}` : `${Math.round(sec / 60)} ${m}`;
};
export const fmtClock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 3600)}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`;
};
export const parseNum = (s: string) => {
  let v = s.replace(/\s/g, '');
  // pasted "1,234.50" / "1.234,50": the last separator is the decimal one
  if (v.includes(',') && v.includes('.')) v = v.lastIndexOf(',') > v.lastIndexOf('.') ? v.replace(/\./g, '') : v.replace(/,/g, '');
  const n = parseFloat(v.replace(',', '.'));
  return isFinite(n) ? n : 0;
};
