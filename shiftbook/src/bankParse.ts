// Turns a bank / wallet push notification into an expense or income. Best effort: unknown formats
// still give an amount and the notification title as merchant, and land in "needs a category".
import { curCode } from './fx';
import { parseAmount } from './money';

const CUR = '(?:₴|грн\\.?|uah|us\\$|\\$|usd|дол\\.?|€|eur|євро|£|gbp|zł|pln|chf|czk|kč)';
// "1 234,50", "1,234.50", "1.234,50", "1234.5". Groups must be exactly three digits on one line, and the number can't
// start inside another one, so "*1234 500 грн", "12:30 150 грн" or a card number on the line above stay out of the amount.
const SP = '[ \\u00a0\\u202f]';
const NUM = `(?<!\\d)(?<!\\d[:.,/])(?:\\d{1,3}(?:${SP}\\d{3})+|\\d{1,3}(?:,\\d{3})+|\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:[.,]\\d{1,2})?(?!\\d)`;
const AMOUNT_RE = new RegExp(`([+\\-−–]?)${SP}?(?:(${NUM})${SP}?(${CUR})|(${CUR})${SP}?([+\\-−–]?)${SP}?(${NUM}))`, 'gi');
const PLAIN_CENTS_RE = new RegExp(`(?<!\\d)(?:\\d{1,3}(?:${SP}\\d{3})+|\\d{1,3}(?:,\\d{3})+|\\d{1,3}(?:\\.\\d{3})+|\\d+)[.,]\\d{2}(?!\\d)`);
// "*1234", "•• 1234", "··1234": the last digits of a card
const MASK_RE = new RegExp(`[*•·∙⋅‧●…]+${SP}?\\d{4}(?!\\d)`, 'g');
const MASK_TEST_RE = new RegExp(MASK_RE.source);
const LET = 'a-zа-яіїєґ';
const SKIP_RE = new RegExp(`(?<![${LET}])(код|code|otp|пароль|password|вхід|login|limit|ставка)(?![${LET}])|парол|verification|підтвердж|кредитн(ий|а) ліміт|депозит(у|і)? нараховано`, 'i');
const CASHBACK_RE = /(кешбек|cashback)/i;
const BALANCE_RE = /(баланс|залишок|доступно|balance|available|bal\.?|кешбек|cashback)\s*:?\s*$/i;
const INCOME_RE = /(зарахуван|зараховано|поповнен|надходжен|отримано|отримали|переказ від|від:|повернен|refund|received|credited|incoming|top.?up|deposit)/i;
const NOISE_RE = /^(оплата|покупка|списання|платіж|переказ|payment|purchase|card|картка|карта|debit|spent|витрата|ви сплатили|оплачено|успішна оплата|transaction)(?=[\s:]|$)[:\s]*/i;

const BANK_RE = /^(monobank|mono|privat ?24|приват ?24|privatbank|приватбанк|пумб|pumb|sense|a-?bank|а-?банк|google wallet|wallet|revolut|wise)$/i;
const APP_NAMES: Record<string, string> = {
  'com.ftband.mono': 'monobank', 'ua.privatbank.ap24': 'ПриватБанк', 'ua.privatbank.p24': 'ПриватБанк', 'com.fuib.android.spot.online': 'ПУМБ',
  'com.google.android.apps.walletnfcrel': 'Google Wallet', 'com.revolut.revolut': 'Revolut', 'com.wise.android': 'Wise', 'com.transferwise.android': 'Wise',
};
/** Shown instead of an empty shop name. */
export const appName = (app: string) => APP_NAMES[app] ?? '';
export const isBankName = (s: string) => BANK_RE.test(s.trim());

/** cur: ISO code when the text names a currency ("$10.80" → USD), else undefined = app currency */
export type Parsed = { amount: number; kind: 'exp' | 'inc'; merchant: string; cur?: string; origAmount?: number; origCur?: string } | null;

// Messengers, social networks, mail and browsers: a sum in a chat is never a payment. Same list in BankNotificationService.kt.
const CHAT_APP_RE = /telegram|whatsapp|viber|securesms|signal|facebook|messenger|instagram|discord|slack|snapchat|skype|tiktok|musically|twitter|reddit|linkedin|vkontakte|tencent|line\.android|android\.gm|mail|outlook|chrome|firefox|browser|youtube|microsoft\.teams/i;
// "Pay for your purchase in instalments", "buy now", "get up to 500 ₴": the bank advertises, nothing was charged
const word = (list: string) => new RegExp(`(?<![${LET}łśćźżóęąń])(${list})(?![${LET}łśćźżóęąń])`, 'i');
const AD_RE = word('оплачуйте|сплачуйте|платіть|розраховуйтес[ья]|купуйте|купляйте|замовляйте|оформіть|оформлюйте|оформляйте|отримуйте|отримайте|скористайтес[ья]|користуйтес[ья]|спробуйте|обирайте|оберіть|дізнайтес[ья]|відкрийте|запросіть|вигравайте|заощаджуйте|економте|повертайте|płać|zapłać|skorzystaj|odbierz|zyskaj|kup|sprawdź|pay in \\d+|pay later|buy now|shop now|apply now|learn more');
const INSTALMENT_AD_RE = word('(оплачуйте|сплачуйте|платіть|розраховуйтес[ья]|купуйте|купляйте|płać|kup)[^\\n.]*(частинами|розстрочк[уи]|raty|ratach)');
const SOFT_AD_RE = word('акці[яїю]|знижк[аиуо]|промокод|розіграш|пропозиці[яїю]|розстрочк[аиу]|вигідно|promo|discount|special offer|rabat|promocja|на місяць|per month');
const PAID_RE = /(оплат|оплач|сплач|покупк|списан|платіж|транзакц|зняття|переказ|зарахов|зарахув|поповнен|повернен|витрата|payment|purchase|paid|spent|charged|debit|transaction|withdraw|refund|received|płatno|zapłac|zakup|transakcj|obciąż|przelew)/i;
const SIGNED_RE = new RegExp(`[−–-]${SP}?(?:${CUR}${SP}?)?\\d[\\d.,\\s]*${CUR}|[−–-]${SP}?${CUR}${SP}?\\d|${CUR}${SP}?[−–-]${SP}?\\d`, 'i');
const CARD_HINT_RE = new RegExp(`баланс|залишок|доступно|balance|saldo|карт[аиуко]|(?<![${LET}])(card|kart[ayąę])(?![${LET}])|(?<!\\d)\\d{4}\\s+\\d[\\d \\u00a0\\u202f.,]*${CUR}`, 'i');
const ONLY_SUM_RE = new RegExp(`^\\s*(?:\\d[\\d \\u00a0\\u202f.,]*${CUR}|${CUR}${SP}?\\d[\\d \\u00a0\\u202f.,]*)\\s*$`, 'i');
/**
 * Whether a notification reports a real charge or income. `known` = the app is a bank or a wallet from our list;
 * any other app must also say so in words, show a card, a balance or a minus sign, or send nothing but the sum.
 */
export function isPaymentNotice(title: string, text: string, app = '', known = true): boolean {
  if (!known && CHAT_APP_RE.test(app)) return false;
  const s = `${title}\n${text}`;
  if (INSTALMENT_AD_RE.test(s)) return false;
  // a real receipt may end with an advert ("Оплата 149 ₴ −149 ₴. Отримайте кешбек"), but it has a minus or a card number
  const proof = SIGNED_RE.test(s) || MASK_TEST_RE.test(s);
  if (!proof && (AD_RE.test(s) || SOFT_AD_RE.test(s))) return false;
  return known || proof || PAID_RE.test(s) || CARD_HINT_RE.test(s) || ONLY_SUM_RE.test(text);
}

const DECLINED_RE = /(відхилен|відмовлен|declined|rejected|не вдалося|не пройшла|недостатньо|insufficient|failed|скасован|cancell?ed)/i;
export const isDeclined = (s: string) => DECLINED_RE.test(s);

/** Amount + kind + merchant from free text: a Shortcuts value like "150", "₴150,00", or a whole Wallet notification body. */
export function parsePaymentText(text: string): Parsed {
  const s = (text || '').trim();
  if (!s || isDeclined(s)) return null;
  if (/^[+\-−–]?\s*\d[\d\s.,]*$/.test(s)) {
    const amount = parseAmount(s);
    return amount ? { amount, kind: 'exp', merchant: '' } : null;
  }
  const p = parseBankNotification('', s);
  if (p) return p;
  // no currency sign: take the first number with cents, or the first plain number
  const m = s.match(PLAIN_CENTS_RE) ?? s.match(/\d+/);
  const amount = m ? parseAmount(m[0]) : 0;
  if (!amount) return null;
  const rest = s.replace(m![0], ' ').replace(MASK_RE, ' ').replace(/\s+/g, ' ').trim();
  return { amount, kind: INCOME_RE.test(s) ? 'inc' : 'exp', merchant: rest.slice(0, 60) };
}

export function parseBankNotification(title: string, text: string): Parsed {
  // card masks ("*1234") are not amounts
  let full = `${title}\n${text}`.replace(MASK_RE, ' ');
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
  // "+50 ₴ cashback" is a bonus, not money spent or earned
  if (CASHBACK_RE.test(full) && found.sign === '+') return null;
  let orig: { origAmount: number; origCur: string } | undefined;
  if (uah && found.cur && found.cur !== 'UAH') {
    orig = { origAmount: found.amount, origCur: found.cur };
    full = (full.slice(0, uah.index) + ' ' + full.slice(uah.index + uah.len)).replace(/\(\s*\)/g, ' ');
    found = { ...uah, sign: found.sign || uah.sign, index: found.index, len: found.len };
  }
  const kind: 'exp' | 'inc' = found.sign === '+' || (!/[−–-]/.test(found.sign) && INCOME_RE.test(full)) ? 'inc' : 'exp';

  const cleaned = (full.slice(0, found.index) + '\n' + full.slice(found.index + found.len))
    .split(/\n|·|\||;/)
    .map(l => l.replace(/(баланс|залишок|доступно|balance|available|кешбек|cashback)[^\n]*/i, '')
      .replace(/\bx+\s?\d{4}/gi, '').replace(/[*•·]{2,}/g, '')
      // "Оплата карткою Visa СІЛЬПО": only the card words go, the shop after them stays
      .replace(/(^|\s)(карткою|картою|картка|картки|карта|карти|card)(\s+(visa|master ?card|maestro|debit|credit|приватбанку?|monobank))*(?=\s|$)/gi, ' ')
      .replace(/(^|\s)(with|using|через)(?=\s|$).*$/i, '')
      .replace(/(на )?сум[уаи](?![а-яіїєґ]):?|\bamount:?/gi, ' ').replace(/^\s+/, '').replace(NOISE_RE, '').replace(/^(в|у|at|in|до|to|from|від)\s+/i, '')
      .replace(/^[\s:,.\-–—]+|[\s:,.\-–—]+$/g, ''))
    .filter(l => l.length >= 2 && !/^\d+([.,]\d+)?$/.test(l) && !/^\d{1,2}[:.]\d{2}/.test(l));
  // "spent 12 € at Netflix", "Від: Іван" win over the notification title
  const named = full.match(/(?:\bat|\sв|\sу|від:?|from:?)\s+([^\n,;]+?)(?:[.,;]\s|\n|$)/i)?.[1]?.trim();
  const generic = /^(з|із|from|a|your|paid|частинами|visa|master ?card|monobank|mono|privat ?24|приват ?24|privatbank|приватбанк|пумб|pumb|sense|a-?bank|а-?банк|google wallet|wallet|revolut|bank|банк)$/i;
  // no shop in the text: the name of the bank or wallet is better than an empty line
  const pick = [named, ...cleaned].find(l => l && l.length >= 2 && !generic.test(l)) ?? (isBankName(title) ? title.trim() : '');
  const merchant = pick.replace(/[\s:,.]+$/, '').slice(0, 60);
  return { amount: found.amount, kind, merchant, cur: found.cur, ...orig };
}
