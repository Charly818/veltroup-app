// Currency conversion for automatically captured payments: a Wallet / bank notification in a
// foreign currency ("$10.80") is recorded in the app currency at the official NBU rate of the
// purchase day, and the original amount + currency stay on the record.
import AsyncStorage from '@react-native-async-storage/async-storage';

const SYM: Record<string, string> = { '₴': 'UAH', '$': 'USD', '€': 'EUR', '£': 'GBP', 'zł': 'PLN' };
const CODE_SYM: Record<string, string> = { UAH: '₴', USD: '$', EUR: '€', GBP: '£', PLN: 'zł' };

/** ISO code of the app currency setting (a symbol like "₴"). */
export const homeCode = (cur: string) => SYM[cur] ?? (/^[a-z]{3}$/i.test(cur) ? cur.toUpperCase() : 'UAH');
/** Display symbol for an ISO code ("USD" → "$"), or the code itself. */
export const curSymbol = (code: string) => CODE_SYM[code] ?? code;

/** ISO code from a currency token found in text: "₴", "грн", "US$", "usd", "€", "євро", "zł"... */
export function curCode(tok: string | undefined | null): string | null {
  if (!tok) return null;
  const s = tok.trim().toLowerCase().replace(/\.$/, '');
  if (s === '₴' || s === 'грн' || s === 'uah') return 'UAH';
  if (s === '$' || s === 'us$' || s === 'usd' || s === 'дол') return 'USD';
  if (s === '€' || s === 'eur' || s === 'євро') return 'EUR';
  if (s === '£' || s === 'gbp') return 'GBP';
  if (s === 'zł' || s === 'zl' || s === 'pln') return 'PLN';
  if (s === 'chf') return 'CHF';
  if (s === 'czk' || s === 'kč') return 'CZK';
  return null;
}

const KEY = 'shiftbook:fx';
let cache: Record<string, number> | null = null;
async function load() {
  if (cache) return cache;
  try { cache = JSON.parse((await AsyncStorage.getItem(KEY)) || '{}'); } catch { cache = {}; }
  return cache!;
}
const ymd = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

/** UAH per 1 unit of `code` on the day of `ts` (NBU official rate). null when offline and not cached. */
export async function nbuRate(code: string, ts: number): Promise<number | null> {
  if (code === 'UAH') return 1;
  const c = await load();
  const day = new Date(Math.min(ts, Date.now()));
  for (let back = 0; back < 5; back++) {
    const d = new Date(day.getFullYear(), day.getMonth(), day.getDate() - back);
    const k = `${code}:${ymd(d)}`;
    if (c[k]) return c[k];
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch(`https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?valcode=${code}&date=${ymd(d)}&json`, { signal: ctl.signal });
      clearTimeout(timer);
      const j = await r.json();
      const rate = Array.isArray(j) && typeof j[0]?.rate === 'number' ? j[0].rate : 0;
      if (rate > 0) {
        c[k] = rate;
        const keys = Object.keys(c);
        if (keys.length > 300) for (const old of keys.slice(0, keys.length - 300)) delete c[old];
        AsyncStorage.setItem(KEY, JSON.stringify(c)).catch(() => {});
        return rate;
      }
    } catch { return null; }
  }
  return null;
}

/** Latest cached rate for a currency, used only as a fallback when the day's rate can't be fetched for days. */
export async function lastKnownRate(code: string): Promise<number | null> {
  if (code === 'UAH') return 1;
  const c = await load();
  const k = Object.keys(c).filter(x => x.startsWith(code + ':')).sort().pop();
  return k ? c[k] : null;
}

/** amount in `from` → amount in `to` at the NBU rates of the day; null when a rate is unavailable. */
export async function convert(amount: number, from: string, to: string, ts: number, fallback = false): Promise<number | null> {
  if (from === to) return amount;
  let a = await nbuRate(from, ts), b = await nbuRate(to, ts);
  if (fallback) { a = a ?? await lastKnownRate(from); b = b ?? await lastKnownRate(to); }
  if (!a || !b) return null;
  return Math.round((amount * a / b) * 100) / 100;
}
