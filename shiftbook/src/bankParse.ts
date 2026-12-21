// Turns a bank / wallet push notification into an expense or income. Best effort: unknown formats
// still give an amount and the notification title as merchant, and land in "needs a category".
import { curCode } from './fx';
import { parseAmount } from './money';

const CUR = '(?:₴|грн\\.?|uah|us\\$|\\$|usd|дол\\.?|€|eur|євро|£|gbp|zł|pln|chf|czk|kč)';
const NUM = '\\d[\\d\\s\\u00a0\\u202f]*(?:[.,]\\d{1,2})?';
const AMOUNT_RE = new RegExp(`([+\\-−–]?)\\s?(?:(${NUM})\\s?(${CUR})|(${CUR})\\s?([+\\-−–]?)\\s?(${NUM}))`, 'gi');
const SKIP_RE = /(код|code|otp|пароль|password|парол|verification|підтвердж|вхід|login|кредитн(ий|а) ліміт|limit|кешбек|cashback|ставка|депозит(у|і)? нараховано)/i;
const BALANCE_RE = /(баланс|залишок|доступно|balance|available|bal\.?)\s*:?\s*$/i;
const INCOME_RE = /(зарахуван|зараховано|поповнен|надходжен|отримано|отримали|переказ від|від:|повернен|refund|received|credited|incoming|top.?up|deposit)/i;
const NOISE_RE = /^(оплата|покупка|списання|платіж|переказ|payment|purchase|card|картка|карта|debit|spent|витрата|ви сплатили|оплачено|успішна оплата|transaction)(?=[\s:]|$)[:\s]*/i;

/** cur: ISO code when the text names a currency ("$10.80" → USD), else undefined = app currency */
export type Parsed = { amount: number; kind: 'exp' | 'inc'; merchant: string; cur?: string; origAmount?: number; origCur?: string } | null;

const DECLINED_RE = /(відхилен|відмовлен|declined|rejected|не вдалося|не пройшла|недостатньо|insufficient|failed|скасован|cancell?ed)/i;
export const isDeclined = (s: string) => DECLINED_RE.test(s);

/** Amount + kind + merchant from free text: a Shortcuts value like "150", "₴150,00", or a whole Wallet notification body. */
export function parsePaymentText(text: string): Parsed {
  const s = (text || '').trim();
  if (!s || isDeclined(s)) return null;
  if (/^[+\-−–]?\s*\d[\d\s\u00a0\u202f]*([.,]\d+)?$/.test(s)) {
    const amount = parseAmount(s);
    return amount ? { amount, kind: 'exp', merchant: '' } : null;
  }
  const p = parseBankNotification('', s);
  if (p) return p;
  // no currency sign: take the first number with cents, or the first plain number
  const m = s.match(/\d[\d\s\u00a0\u202f]*[.,]\d{2}(?!\d)/) ?? s.match(/\d+/);
  const amount = m ? parseAmount(m[0]) : 0;
  if (!amount) return null;
  const rest = s.replace(m![0], ' ').replace(/[*•]+\s?\d{4}/g, ' ').replace(/\s+/g, ' ').trim();
  return { amount, kind: INCOME_RE.test(s) ? 'inc' : 'exp', merchant: rest.slice(0, 60) };
}

export function parseBankNotification(title: string, text: string): Parsed {
  let full = `${title}\n${text}`;
  if (isDeclined(full)) return null;
  if (SKIP_RE.test(full) && !/(оплата|покупка|payment|purchase)/i.test(full)) return null;
  type Hit = { amount: number; sign: string; index: number; len: number; cur?: string };
  let found: Hit | null = null, uah: Hit | null = null;
  AMOUNT_RE.lastIndex = 0;
  for (let m; (m = AMOUNT_RE.exec(full));) {
    const before = full.slice(Math.max(0, m.index - 14), m.index);
    if (BALANCE_RE.test(before)) continue;
    const amount = parseAmount(m[2] ?? m[6] ?? '');
    if (!amount) continue;
    const hit = { amount, sign: m[1] || m[5] || '', index: m.index, len: m[0].length, cur: curCode(m[3] || m[4]) ?? undefined };
    if (!found) { found = hit; if (!hit.cur || hit.cur === 'UAH') break; continue; }
    // "10.80 USD (431.20 грн)": the bank already gives the hryvnia amount, use it
    if (hit.cur === 'UAH') { uah = hit; break; }
  }
  if (!found) return null;
  let orig: { origAmount: number; origCur: string } | undefined;
  if (uah && found.cur && found.cur !== 'UAH') {
    orig = { origAmount: found.amount, origCur: found.cur };
    full = (full.slice(0, uah.index) + ' ' + full.slice(uah.index + uah.len)).replace(/\(\s*\)/g, ' ');
    found = { ...uah, sign: found.sign || uah.sign, index: found.index, len: found.len };
  }
  const kind: 'exp' | 'inc' = found.sign === '+' || (!/[−–-]/.test(found.sign) && INCOME_RE.test(full)) ? 'inc' : 'exp';

  const cleaned = (full.slice(0, found.index) + '\n' + full.slice(found.index + found.len))
    .split(/\n|·|\||;/)
    .map(l => l.replace(/(баланс|залишок|доступно|balance|available)[^\n]*/i, '')
      .replace(/(\*|•|x)+\s?\d{4}/gi, '').replace(/[*•]{2,}/g, '')
      .replace(/(^|\s)(with|using|через|карткою|картою|card)(?=\s|$).*$/i, '')
      .replace(/(на )?сум[уаи](?![а-яіїєґ]):?|\bamount:?/gi, ' ').replace(/^\s+/, '').replace(NOISE_RE, '').replace(/^(в|у|at|in|до|to|from|від)\s+/i, '')
      .replace(/^[\s:,.\-–—]+|[\s:,.\-–—]+$/g, ''))
    .filter(l => l.length >= 2 && !/^\d+([.,]\d+)?$/.test(l) && !/^\d{1,2}[:.]\d{2}/.test(l));
  // "spent 12 € at Netflix", "Від: Іван" win over the notification title
  const named = full.match(/(?:\bat|\sв|\sу|від:?|from:?)\s+([^\n,;]+?)(?:[.,;]\s|\n|$)/i)?.[1]?.trim();
  const generic = /^(monobank|mono|privat ?24|приват ?24|privatbank|приватбанк|пумб|pumb|sense|a-?bank|а-?банк|google wallet|wallet|revolut|bank|банк)$/i;
  const pick = [named, ...cleaned].find(l => l && l.length >= 2 && !generic.test(l)) ?? '';
  const merchant = pick.replace(/[\s:,.]+$/, '').slice(0, 60);
  return { amount: found.amount, kind, merchant, cur: found.cur, ...orig };
}
