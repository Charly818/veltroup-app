// Bank statement import (CSV / XLS / XLSX): monobank, Privat24, PUMB, Revolut, Wise and generic exports.
import * as XLSX from 'xlsx';
import { curCode } from './fx';
import { addDays, dayKey } from './model';
import { Category, guessCategory, normMerchant, OTHER_EXP, OTHER_INC, Rule, Txn } from './money';

export type StmtRow = {
  key: string; ts: number; amount: number; kind: 'exp' | 'inc'; merchant: string; catId: string;
  guessed: boolean; dup: boolean; transfer: boolean; selected: boolean;
  /** ISO currency of the amount when the file names it */
  cur?: string; origAmount?: number; origCur?: string;
};

// ---- text decoding (UTF-8 or Windows-1251, which Ukrainian banks still use) ----
const CP1251 = 'ЂЃ‚ѓ„…†‡€‰Љ‹ЊЌЋЏђ‘’“”•–—\u0098™љ›њќћџ\u00a0ЎўЈ¤Ґ¦§Ё©Є«¬\u00ad®Ї°±Ііґµ¶·ё№є»јЅѕїАБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя';
function decodeUtf8(b: Uint8Array): string | null {
  let out = ''; let i = 0;
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) i = 3;
  while (i < b.length) {
    const c = b[i];
    let cp: number; let n: number;
    if (c < 0x80) { cp = c; n = 0; } else if (c >> 5 === 6) { cp = c & 31; n = 1; } else if (c >> 4 === 14) { cp = c & 15; n = 2; } else if (c >> 3 === 30) { cp = c & 7; n = 3; } else return null;
    if (i + n >= b.length + (n ? 0 : 1)) return null;
    for (let k = 1; k <= n; k++) { const d = b[i + k]; if (d >> 6 !== 2) return null; cp = (cp << 6) | (d & 63); }
    out += String.fromCodePoint(cp); i += n + 1;
  }
  return out;
}
const decode1251 = (b: Uint8Array) => { let s = ''; for (const c of b) s += c < 0x80 ? String.fromCharCode(c) : CP1251[c - 0x80]; return s; };
const decodeUtf16 = (b: Uint8Array, le: boolean) => { let s = ''; for (let i = 2; i + 1 < b.length; i += 2) s += String.fromCharCode(le ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]); return s; };

function decodeText(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return decodeUtf16(b, true);
  if (b[0] === 0xfe && b[1] === 0xff) return decodeUtf16(b, false);
  return decodeUtf8(b) ?? decode1251(b);
}

const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;
const isOle = (b: Uint8Array) => b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
export const isPdf = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

function readGrid(b: Uint8Array): string[][] {
  let wb: XLSX.WorkBook;
  if (isZip(b) || isOle(b)) wb = XLSX.read(b, { type: 'array', raw: false, cellDates: false });
  else {
    const text = decodeText(b);
    // HTML "xls" exports (old Privat24) parse fine as well
    const first = text.split(/\r?\n/).slice(0, 15).join('\n');
    const semi = (first.match(/;/g) ?? []).length, comma = (first.match(/,/g) ?? []).length, tab = (first.match(/\t/g) ?? []).length;
    const FS = tab > semi && tab > comma ? '\t' : semi >= comma ? ';' : ',';
    wb = XLSX.read(text, { type: 'string', raw: true, FS } as XLSX.ParsingOptions);
  }
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: false, defval: '', dateNF: 'dd.mm.yyyy hh:mm:ss' });
  return grid.map(r => r.map(c => String(c ?? '').trim()));
}

// ---- columns ----
type Cols = { date: number; time: number; amount: number; debit: number; credit: number; desc: number; desc2: number; mcc: number; cat: number; type: number; state: number; cur: number; curFixed?: string };
const has = (h: string, ...w: string[]) => w.some(x => h.includes(x));
const isoOf = (v?: string): string | undefined => { const s = (v ?? '').trim(); return curCode(s) ?? (/^[A-Z]{3}$/.test(s) ? s : undefined); };
function findHeader(grid: string[][]): { row: number; cols: Cols } | null {
  for (let r = 0; r < Math.min(grid.length, 40); r++) {
    const hs = grid[r].map(h => h.toLowerCase());
    const c: Cols = { date: -1, time: -1, amount: -1, debit: -1, credit: -1, desc: -1, desc2: -1, mcc: -1, cat: -1, type: -1, state: -1, cur: -1 };
    hs.forEach((h, i) => {
      if (!h) return;
      if (c.date < 0 && has(h, 'дата', 'date', 'started date', 'completed date') && !has(h, 'валют')) c.date = i;
      else if (c.time < 0 && (h === 'час' || h === 'time' || h === 'время')) c.time = i;
      else if (c.mcc < 0 && h.includes('mcc')) c.mcc = i;
      else if (c.debit < 0 && has(h, 'списан', 'витрат', 'дебет', 'debit', 'paid out', 'withdrawal', 'расход')) c.debit = i;
      else if (c.credit < 0 && has(h, 'надходж', 'зарахув', 'кредит', 'credit', 'paid in', 'deposit', 'приход')) c.credit = i;
      else if (c.amount < 0 && has(h, 'сума в валюті картки', 'сума в валюті рахунку', 'сума операції у валюті картки', 'card currency')) c.amount = i;
      else if (has(h, 'сума', 'amount', 'сумма') && !has(h, 'комісі', 'кешбек', 'fee', 'cashback', 'залишок', 'balance', 'курс')) { if (c.amount < 0) c.amount = i; }
      else if (c.desc < 0 && has(h, 'деталі', 'опис', 'призначення', 'description', 'details', 'merchant', 'контрагент', 'одержувач', 'отримувач', 'payee', 'назва', 'описание', 'narrative', 'reference')) c.desc = i;
      else if (c.desc >= 0 && c.desc2 < 0 && has(h, 'контрагент', 'merchant', 'отримувач', 'payee', 'counterparty')) c.desc2 = i;
      else if (c.cat < 0 && has(h, 'категорі', 'category')) c.cat = i;
      else if (c.type < 0 && (h === 'type' || h === 'тип' || h === 'тип операції')) c.type = i;
      else if (c.state < 0 && (h === 'state' || h === 'status' || h === 'статус' || h === 'стан')) c.state = i;
    });
    // currency of the amount column: "(USD)" in its header, else "card currency", else a plain "Currency" column.
    // Next to "amount in card currency" a plain column names the currency of the purchase, not of that amount.
    const ah = c.amount >= 0 ? hs[c.amount] : '';
    c.curFixed = isoOf(grid[r][c.amount]?.match(/[(,]\s*([^\s(),]{1,4})\s*\)?$/)?.[1]);
    const find = (f: (h: string) => boolean) => hs.findIndex((h, i) => i !== c.amount && f(h));
    c.cur = find(h => /^(валюта (картки|рахунку)|(card|account) currency)$/.test(h));
    if (c.cur < 0 && !has(ah, 'валюті картки', 'валюті рахунку', 'card currency')) c.cur = find(h => /^(валюта|currency|currency code)$/.test(h));
    if (c.date >= 0 && (c.amount >= 0 || c.debit >= 0 || c.credit >= 0) && c.desc >= 0) return { row: r, cols: c };
  }
  return null;
}

// ---- values ----
function parseDate(s: string, time = ''): number {
  const v = `${s} ${time}`.trim();
  let m = v.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0)).getTime();
  m = v.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    let y = Number(m[3]); if (y < 100) y += 2000;
    let d = Number(m[1]), mo = Number(m[2]);
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]; // US-style m/d/y
    return new Date(y, mo - 1, d, Number(m[4] ?? 12), Number(m[5] ?? 0), Number(m[6] ?? 0)).getTime();
  }
  const n = Number(s); // Excel serial date
  if (n > 30000 && n < 80000) { const d = new Date(Math.round((n - 25569) * 86400000)); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12).getTime(); }
  return NaN;
}
function parseSigned(s: string): number {
  if (!s) return NaN;
  const neg = /^\s*[-−–(]/.test(s) || /-\s*$/.test(s);
  let t = s.replace(/[^\d.,]/g, '');
  if (!t) return NaN;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = parseFloat(t);
  return isFinite(n) ? (neg ? -n : n) : NaN;
}

const MCC: [number, number, string][] = [
  [5411, 5412, 'food'], [5422, 5499, 'food'], [5811, 5814, 'cafe'], [4111, 4131, 'transport'], [4011, 4011, 'transport'], [4511, 4582, 'transport'], [4789, 4789, 'transport'],
  [7523, 7523, 'transport'], [5541, 5542, 'fuel'], [5983, 5983, 'fuel'], [4900, 4900, 'bills'], [4812, 4816, 'mobile'], [4899, 4899, 'mobile'],
  [5912, 5912, 'health'], [8011, 8099, 'health'], [5122, 5122, 'health'], [5611, 5699, 'clothes'], [5977, 5977, 'clothes'], [7230, 7230, 'clothes'], [5661, 5661, 'clothes'],
  [7832, 7841, 'fun'], [7911, 7999, 'fun'], [5815, 5818, 'subs'], [5200, 5261, 'home'], [5712, 5734, 'home'], [5310, 5311, 'home'], [5331, 5331, 'home'], [5995, 5995, 'pets'], [742, 742, 'pets'],
  [8211, 8299, 'edu'], [5942, 5943, 'edu'], [5992, 5992, 'gifts'], [5947, 5947, 'gifts'],
];
const mccKey = (mcc: number) => MCC.find(([a, b]) => mcc >= a && mcc <= b)?.[2];
const TRANSFER_RE = /(між своїми|власн(ий|ого) рахун|на свою картку|зі своєї картки|переказ на картку|переказ з картки|з картки на картку|card to card|p2p|поповнення .*(картк|рахун|банки)|на банку|з банки|exchange|обмін валют|зняття готівки|cash withdrawal|atm|банкомат|own account|transfer to|transfer from)/i;

export type StmtResult = { rows: StmtRow[]; error?: 'pdf' | 'format' | 'empty' };

export function parseStatement(bytes: Uint8Array, existing: Txn[], rules: Rule[], cats: Category[]): StmtResult {
  if (isPdf(bytes)) return { rows: [], error: 'pdf' };
  let grid: string[][];
  try { grid = readGrid(bytes); } catch { return { rows: [], error: 'format' }; }
  const h = findHeader(grid);
  if (!h) return { rows: [], error: 'format' };
  const c = h.cols;
  const rows: StmtRow[] = [];
  for (let r = h.row + 1; r < grid.length; r++) {
    const g = grid[r];
    const ts = parseDate(g[c.date] ?? '', c.time >= 0 ? g[c.time] : '');
    if (!isFinite(ts)) continue;
    // Revolut and others list payments that never went through
    if (c.state >= 0 && /(revert|declin|fail|cancel|відхил|скасов|відмов)/i.test(g[c.state] ?? '')) continue;
    let amt = NaN;
    if (c.amount >= 0) amt = parseSigned(g[c.amount] ?? '');
    if (!isFinite(amt) || amt === 0) {
      const d = c.debit >= 0 ? parseSigned(g[c.debit] ?? '') : NaN, cr = c.credit >= 0 ? parseSigned(g[c.credit] ?? '') : NaN;
      if (isFinite(d) && d !== 0) amt = -Math.abs(d); else if (isFinite(cr) && cr !== 0) amt = Math.abs(cr);
    }
    if (!isFinite(amt) || amt === 0) continue;
    const type = c.type >= 0 ? (g[c.type] ?? '').toLowerCase() : '';
    const kind: 'exp' | 'inc' = amt < 0 || /(debit|списан|витрат)/.test(type) ? 'exp' : 'inc';
    const amount = Math.round(Math.abs(amt) * 100) / 100;
    const merchant = ((c.desc2 >= 0 && g[c.desc2]) || g[c.desc] || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const key = `stmt_${new Date(ts).toISOString().slice(0, 16)}_${kind}_${amount}_${normMerchant(merchant).slice(0, 24)}`;
    let catId: string | null = null;
    if (kind === 'exp') {
      catId = guessCategory(merchant, rules, cats) ?? guessCategory(c.cat >= 0 ? g[c.cat] ?? '' : '', [], cats);
      const mk = c.mcc >= 0 ? mccKey(Number(g[c.mcc])) : undefined;
      if (!catId && mk) catId = cats.find(x => x.key === mk)?.id ?? null;
    } else if (/(повернен|refund|cashback|кешбек)/i.test(merchant)) catId = cats.find(x => x.key === 'refund')?.id ?? null;
    const transfer = TRANSFER_RE.test(merchant);
    const cur = c.curFixed ?? (c.cur >= 0 ? isoOf(g[c.cur]) : undefined);
    rows.push({
      key, ts, amount, kind, merchant, catId: catId ?? (kind === 'exp' ? OTHER_EXP : OTHER_INC), guessed: !!catId,
      dup: false, transfer, selected: !transfer, ...(cur ? { cur } : {}),
    });
  }
  // the same line twice inside one file is still two payments: keep keys unique
  const count = new Map<string, number>();
  for (const x of rows) { const n = count.get(x.key) ?? 0; count.set(x.key, n + 1); if (n) x.key += `_${n}`; }
  if (!rows.length) return { rows, error: 'empty' };
  markDups(rows, existing);
  return { rows: rows.sort((a, b) => b.ts - a.ts) };
}

/** Marks rows that are already in the journal; call again after converting amounts. */
export function markDups(rows: StmtRow[], existing: Txn[]) {
  for (const x of rows) { x.dup = false; x.selected = !x.transfer; }
  // duplicate: already imported, or the same amount and kind within a day (e.g. captured by Apple Pay).
  // One saved operation explains one line only: two equal bus tickets with one captured leave one new.
  const free = new Map(existing.map(x => [x.id, x]));
  for (const x of rows) if (free.delete(x.key)) x.dup = true;
  for (const r of rows) {
    if (r.dup) continue;
    const m = normMerchant(r.merchant).slice(0, 4);
    let best: Txn | null = null;
    for (const x of free.values()) {
      const same = Math.abs(x.amount - r.amount) < 0.01 || (!!r.origCur && x.origCur === r.origCur && x.origAmount === r.origAmount);
      if (x.kind !== r.kind || !same || Math.abs(x.ts - r.ts) >= 36 * 3600000) continue;
      if (x.merchant && m && normMerchant(x.merchant).slice(0, 4) !== m && x.source !== 'applepay' && x.source !== 'notif') continue;
      if (!best || Math.abs(x.ts - r.ts) < Math.abs(best.ts - r.ts)) best = x;
    }
    if (best) { free.delete(best.id); r.dup = true; }
  }
  for (const x of rows) if (x.dup) x.selected = false;
}

/** Amounts in another currency → app currency at the rate of the operation's day. false when a rate is unavailable (offline). */
export async function convertRows(rows: StmtRow[], home: string, convert: (a: number, from: string, to: string, ts: number) => Promise<number | null>): Promise<boolean> {
  const groups = new Map<string, StmtRow[]>();
  for (const r of rows) if (r.cur && r.cur !== home) { const k = `${r.cur} ${dayKey(r.ts)}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const queue = [...groups.values()]; let ok = true;
  const work = async () => {
    for (let g = queue.pop(); g && ok; g = queue.pop()) for (const r of g) {
      const v = await convert(r.amount, r.cur!, home, r.ts);
      if (v == null) { ok = false; return; }
      r.origAmount = r.amount; r.origCur = r.cur; r.amount = v; r.cur = home;
    }
  };
  await Promise.all(Array.from({ length: 5 }, work));
  return ok;
}

export const rowsToTxns = (rows: StmtRow[]): Txn[] => rows.filter(r => r.selected).map(r => ({
  id: r.key, ts: r.ts, amount: r.amount, kind: r.kind, catId: r.catId, merchant: r.merchant, note: '', source: 'manual',
  review: r.kind === 'exp' && !r.guessed,
  ...(r.origCur ? { origAmount: r.origAmount, origCur: r.origCur } : {}),
}));
export { addDays };
