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
const HAS_MASK_RE = new RegExp(MASK_RE.source);
// monobank and others put an emoji in front of the sum ("🛒 149 ₴ Сільпо"); written as code units, no \\p{} in Hermes
const EMOJI_RE = /[\ud83c-\ud83e][\udc00-\udfff]|[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff\u3030\u303d\u3297\u3299\ufe0e\ufe0f\u200d\u20e3]/g;
const LET = 'a-zа-яіїєґłśćźżóęąń';
const word = (list: string, flags = 'i') => new RegExp(`(?<![${LET}])(?:${list})(?![${LET}])`, flags);
const SKIP_RE = new RegExp(`(?<![${LET}])(код|code|otp|пароль|password|вхід|login|ставка)(?![${LET}])|парол|verification|підтвердж|депозит(у|і)? нараховано`, 'i');
const CASHBACK_RE = /(кешбек|cashback)/i;
const BALANCE_RE = /(баланс|залишок|доступно|ліміт[а-яії]*|(?<!new )balance|available|limit|bal\.?|бал\.?|кешбек|cashback)\s*[:—]?\s*$/i;
const INCOME_RE = /(зарахуван|зараховано|нарахован|поповнен(?!ня мобільного)|надходжен|отримано|отримали|переказ від|від:|повернен|refund|received|credited|incoming|top.?up|deposit)/i;
const NOISE_RE = /^(оплата частинами|покупка частинами|you (?:sent|spent|paid|received)|зараховано|зарахування|надходження|поповнення(?! мобільного)|списано|сплачено|zakup|płatność|transakcja|przelew|оплата|покупка|списання|платіж|переказ|payment|purchase|card|картка|карта|debit|spent|витрата|ви сплатили|оплачено|успішна оплата|transaction)(?=[\s:.,]|$)[\s:.,]*/i;

// ---- what is not a payment ----
/** Messengers, social networks, mail and browsers: a sum in a chat is never a payment. Same list in BankNotificationService.kt. */
export const CHAT_APP_RE = /(?<!pro)gram(?![a-z])|whatsapp|viber|securesms|signal|facebook|messenger|discord|slack|snapchat|skype|tiktok|musically|twitter|reddit|linkedin|vkontakte|tencent|naver\.line|android\.gm$|mail|outlook|chrome|firefox|browser|youtube|microsoft\.teams/i;
const PAY_IN_PARTS = '(?:оплачуй|сплачуй|розраховуй|купуй|купляй|розділи|розбий|перетвори)[а-яіїєґ]*|платіть|купи|płać|kup';
const BANK_APP_RE = /bank|wallet|pay|finans|finance|credit/i;
/** "Pay for your purchase in instalments", "buy now", "get 50 ₴": the bank advertises, nothing was charged. */
const AD_WORDS = `${PAY_IN_PARTS}|замовляй(?:те)?|оформ(?:и|іть|люйте|ляйте)|отрим(?:уй|ай)(?:те)?|скористай(?:ся|тес[ья])|користуй(?:ся|тес[ья])|спробуй(?:те)?|обирай(?:те)?|обер(?:и|іть)|дізнай(?:ся|тес[ья])|відкри(?:й|йте)|запро(?:си|сіть|шуй|шуйте)|вигр(?:ай|айте|авай|авайте)|заощаджуй(?:те)?|економ(?:те)?|повертай(?:те)?|поповни|поповніть|сплатіть|оплатіть|zapłać|skorzystaj|odbierz|zyskaj|sprawdź|pay in \\d+|pay later|buy now|shop now|apply now|learn more`;
const AD_RE = word(AD_WORDS);
const PARTS_AD_RE = word(`(?:${PAY_IN_PARTS})(?![${LET}])[^\\n.]*(?:частинами|частин[иу]|розстрочк[уи]|raty|ratach|instal\\w+)`);
const OFFER_RE = word('кредит|кредитка|позик[аиу]|готівка|акці[яїю]|знижк[аиуо]|знижкою|промокод|розіграш|пропозиці[яїю]|розстрочк[аиу]|вигідно|бонус(?:и|ів|ами)?|доступний кредит|доступна позика|схвалено|promo|discount|special offer|rabat|promocja');
/** Asked for or planned, but not charged yet. */
const NOT_YET_RE = word('наступн(?:ий|а|е) (?:платіж|оплата|списання)|нагаду(?:ємо|вання|ю)|заплановано|буде (?:списано|стягнуто|знято)|спишемо|спишеться|до (?:сплати|оплати)|рахунок (?:на|до) (?:оплату|сплати)|очіку(?:є|ється|ємо)(?: на)? оплат[иу]|оплата при отриманні|післяплата|просить|запит на|upcoming|will be (?:charged|debited)|reminder|payment (?:is )?due|due (?:on|date|by)|requests|requested|zostanie (?:pobran[aey]|obciążon[aey])|przypomnienie|do zapłaty');
/** Statements and summaries: a total for a period, not one payment. */
const REPORT_RE = word('виписка|звіт|підсумки|ви витратили|(?:ваші )?витрати(?: за| у| в)?|кешбек[а-я]* за|statement|summary|report');
const SPENT_RE = /витрат|spent|spending/i;
const PERIOD_RE = /^[^\n.]*?\s(?:(?:за|цього|минулого) (?:тиждень|тижня|місяць|місяця|рік|року)|(?:this|last) (?:week|month|year)|so far)(?![a-zа-яіїє])/i;
/** A savings goal or a jar: "накопичено 5 000 ₴ з 10 000 ₴". */
const GOAL_RE = word('ціль|цілі|накопичено|зібрано|(?:за)?лишилос[ья]|долуч(?:айся|айтес[ья]|итис[ья])|goal|saved|raised');
/** Words a receipt uses for money that has already moved. */
const CHARGE_WORDS = 'оплата|оплату|оплачено|оплатили|сплачено|сплатили|покупка|покупку|купівля|списано|списання|списали|платіж|транзакці[яюї]|операці[яюї]|зняття|знято|переказ|переказано|переказали|зараховано|зарахування|надходження|поповнення|поповнено|повернення|повернено|погашення|погашено|витрата|комісі[яю]|payment|purchase|paid|spent|charged|debit|debited|transaction|withdrawal|withdrawn|refund|refunded|received|sent|transfer|płatność|zapłacono|zakup|transakcja|obciążenie|przelew|wypłata';
const CHARGE_RE = word(CHARGE_WORDS);
const DONE_RE = word('оплачено|сплачено|списано|знято|переказано|погашено|зараховано|paid|spent|charged|debited|withdrawn|refunded|received|zapłacono');
/** "up to 500 ₴", "from 354 ₴", "get $10": an offer, not a sum that was charged */
const UP_TO_RE = /(?:^|\s)(?:від|до|from|up to|od|do|get|earn|win|save|(?:по)?даруємо|нарахуємо|повернемо)\s*$/i;
const PER_MONTH_RE = /^\s*(?:на місяць|в місяць|щомісяця|\/\s?міс|per month|a month|\/\s?mo\b|×|[xх]\s?\d)/i;
/** A balance or "1218 334,55 ₴" (card digits before the sum) only appears in a real statement of the account. */
const ACCOUNT_RE = new RegExp(`(?<![${LET}])(?:баланс|залишок|бал\\.|(?<!new )balance|saldo)(?![${LET}])|(?<![\\d.])\\d{4}\\s+\\d[\\d \\u00a0\\u202f.,]*${CUR}`, 'i');

/** cur: ISO code when the text names a currency ("$10.80" → USD), else undefined = app currency */
export type Parsed = { amount: number; kind: 'exp' | 'inc'; merchant: string; cur?: string; origAmount?: number; origCur?: string } | null;

const CUT_RE = new RegExp(`(?:баланс|залишок|доступно|доступний ліміт|кредитний ліміт|(?<!new )balance|available|limit(?!ed)|кешбек|cashback)[^\\n]*|(?<![${LET}])(?:бал\\.|(?:за)?лишилос[ья])[^\\n]*|(?<![${LET}])(?:${AD_WORDS})(?![${LET}])[^\\n]*`, 'i');
const CARD_WORDS_RE = /(^|\s)(карткою|картою|картка|картки|картку|карта|карти|карту|card|karta|kartą|karty)(\s+(visa|master ?card|maestro|debit|credit|приватбанку?|monobank|ending( in)?( \d{4})?))*(?=[\s:,.]|$)/gi;
const BANK = 'monobank|mono|privat ?24|приват ?24|privatbank|приватбанк|пумб|pumb|sense|sense bank|a-?bank|а-?банк|ощадбанк|oschadbank|raiffeisen|райффайзен|google wallet|google pay|wallet|revolut|wise|paypal|mbank|iko|pko|ing|santander|millennium|pekao|alior';
const GENERIC_RE = new RegExp(`^(?:${BANK}|bank|банк|з|із|from|a|your|you|paid|to|на|до|по|в|у|частинами|visa|master ?card)$`, 'i');
const BANK_RE = new RegExp(`^(?:${BANK})$`, 'i');
// a title such as "Рахунок оплачено" or "Payment received" is only used when there is nothing better
const RECEIPT_WORD_RE = new RegExp(`^(?:${CHARGE_WORDS}|${BANK}|рахунок|рахунку|успішн[аоий]+|пройш[лоа]+|виконан[оа]|здійснен[оа]|щомісячн[аий]+|частинами|нов[аий]+|ваш[аіе]?|за|із?|з|картк[аиуою]+|картою|кредиту|you|your|successful|successfully|completed|approved|new|with|from|card|account|monthly|was|added|to)$`, 'i');
const onlyReceiptWords = (l: string) => l.split(/[\s:,.!]+/).filter(Boolean).every(w => RECEIPT_WORD_RE.test(w));
const APP_NAMES: Record<string, string> = {
  'com.ftband.mono': 'monobank', 'ua.privatbank.ap24': 'ПриватБанк', 'ua.privatbank.p24': 'ПриватБанк', 'com.fuib.android.spot.online': 'ПУМБ',
  'com.google.android.apps.walletnfcrel': 'Google Wallet', 'com.revolut.revolut': 'Revolut', 'com.wise.android': 'Wise', 'com.transferwise.android': 'Wise',
};
/** Goes into the note when the notification has no shop, so the line in the list still says where it came from. */
export const bankName = (app: string, title: string) => APP_NAMES[app] ?? (BANK_RE.test(title.trim()) ? title.trim() : '');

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
  const rest = s.replace(m![0], ' ').replace(MASK_RE, ' ').replace(EMOJI_RE, ' ').replace(/\s+/g, ' ').trim();
  return { amount, kind: INCOME_RE.test(s) ? 'inc' : 'exp', merchant: rest.slice(0, 60) };
}

/** Card masks ("*1234") are not amounts and emojis are not shop names. */
const clean = (title: string, text: string) => `${title}\n${text}`.replace(MASK_RE, ' ').replace(EMOJI_RE, ' ');

type Hit = { amount: number; sign: string; index: number; len: number; cur?: string };
function findAmount(full: string): { found: Hit | null; uah: Hit | null } {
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
  return { found, uah };
}

/**
 * Whether a notification reports money that has really moved, not an advert, a reminder or a chat message.
 * `known` = the app is a bank or a wallet from our list; any other app must also say so in words, show a card,
 * a balance or a minus sign, or send nothing but the sum.
 */
export function isPaymentNotice(title: string, text: string, app = '', known = true): boolean {
  if (CHAT_APP_RE.test(app)) return false;
  const full = clean(title, text);
  const { found } = findAmount(full);
  if (!found) return false;
  const head = full.slice(0, found.index), sum = full.slice(found.index, found.index + found.len), tail = full.slice(found.index + found.len);
  // an advert opens with the invitation, a receipt with the sum or a word for a charge
  if (PARTS_AD_RE.test(head) || NOT_YET_RE.test(head) || REPORT_RE.test(head) || (SPENT_RE.test(head) && PERIOD_RE.test(tail))) return false;
  // "−149 ₴", "₴-149" is a charge; the dash in "10-50 ₴" or "from the bank - 149 ₴" is not a minus
  const dash = /[−–-]/.test(found.sign), range = dash && /\d$/.test(head);
  if (dash && !range && (!/^[−–-]\s/.test(sum) || !/\S[^\S\n]*$/.test(head))) return true;
  if (GOAL_RE.test(head) || CASHBACK_RE.test(head)) return false;
  const offer = range || UP_TO_RE.test(head) || PER_MONTH_RE.test(tail), ad = AD_RE.test(head);
  if (!offer && !ad && (DONE_RE.test(head) || (CHARGE_RE.test(head) && !OFFER_RE.test(head)))) return true;
  if (ad || NOT_YET_RE.test(tail)) return false;
  if (ACCOUNT_RE.test(full) || HAS_MASK_RE.test(`${title}\n${text}`)) return true;
  if (offer || AD_RE.test(tail) || OFFER_RE.test(full)) return false;
  return known || BANK_APP_RE.test(app) || found.sign === '+' || CHARGE_RE.test(tail) || clean('', text).trim() === sum.trim();
}

export function parseBankNotification(title: string, text: string): Parsed {
  let full = clean(title, text);
  if (isDeclined(full)) return null;
  if (SKIP_RE.test(full) && !/(оплата|покупка|payment|purchase)/i.test(full)) return null;
  const { found: first, uah } = findAmount(full);
  if (!first) return null;
  let found: Hit = first;
  // "+50 ₴ cashback" is a bonus, not money spent or earned
  if (CASHBACK_RE.test(full) && found.sign === '+') return null;
  let orig: { origAmount: number; origCur: string } | undefined;
  if (uah && found.cur && found.cur !== 'UAH') {
    orig = { origAmount: found.amount, origCur: found.cur };
    full = (full.slice(0, uah.index) + ' ' + full.slice(uah.index + uah.len)).replace(/\(\s*\)/g, ' ');
    found = { ...uah, sign: found.sign || uah.sign, index: found.index, len: found.len };
  }
  const kind: 'exp' | 'inc' = found.sign === '+' || (!/[−–-]/.test(found.sign) && INCOME_RE.test(full)) ? 'inc' : 'exp';

  // everything around the sum, without the balance, cashback and adverts that may follow the shop on the same line
  const rest = `${full.slice(0, found.index)}\n${full.slice(found.index + found.len)}`.split(/\n|·|\||;/).map(l => l.replace(CUT_RE, '').replace(AMOUNT_RE, ' '));
  const cleaned = rest
    .map(l => l.replace(/\bx+\s?\d{4}/gi, '').replace(/[*•·]{2,}/g, '')
      .replace(/(^|\s)(with|using|через)(?=\s|$).*$/i, '')
      // "Оплата карткою Visa СІЛЬПО": only the card words go, the shop after them stays
      .replace(CARD_WORDS_RE, ' ')
      .replace(/(на )?сум[уаи](?![а-яіїєґ]):?|\bamount:?/gi, ' ').replace(/^\s+/, '').replace(NOISE_RE, '').replace(/^(в|у|at|in|до|to|from|від)\s+/i, '')
      .replace(/^[\s:,.()\-–—]+|[\s:,.()\-–—]+$/g, '').replace(/\s+sent you$/i, '').replace(/\s+/g, ' '))
    .filter(l => l.length >= 2 && !/^\d+([.,]\d+)?$/.test(l) && !/^\d{1,2}[:.]\d{2}/.test(l));
  // "spent 12 € at Netflix", "Від: Іван" win over the notification title
  const named = rest.join('\n').match(/(?:\bat|\sв|\sу|від:?|from:?)\s+([^\n,;]+?)(?:[.,;]\s|\n|$)/i)?.[1]?.replace(CARD_WORDS_RE, ' ').trim();
  const names = [named && /^[а-яіїєґ]/.test(named) ? '' : named, ...cleaned].filter((l): l is string => !!l && l.length >= 2 && !GENERIC_RE.test(l));
  const merchant = (names.find(l => !onlyReceiptWords(l)) ?? names[0] ?? '').replace(/[\s:,.]+$/, '').slice(0, 60);
  return { amount: found.amount, kind, merchant, cur: found.cur, ...orig };
}
