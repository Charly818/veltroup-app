// Expenses & budget: types, default categories, auto-categorisation, aggregations, subscriptions.
import { addDays, dayKey, fromKey } from './model';

export type TxnKind = 'exp' | 'inc';
export type TxnSource = 'manual' | 'applepay' | 'notif' | 'sub';
export type Txn = {
  id: string; ts: number; amount: number; kind: TxnKind; catId: string;
  merchant: string; note: string; source: TxnSource; card?: string; subId?: string;
  /** foreign-currency payment: what was actually charged (amount above is converted at the NBU rate) */
  origAmount?: number; origCur?: string;
  /** true when the category was guessed as "other" for an unknown merchant: asks the user once */
  review?: boolean;
};
export type Category = { id: string; key?: string; name?: string; icon: string; color: string; kind: TxnKind; limit?: number };
export type Rule = { match: string; catId: string };
export type SubPeriod = 'week' | 'month' | 'year';
export type Sub = { id: string; name: string; amount: number; catId: string; period: SubPeriod; next: string; active: boolean; auto: boolean;
  /** billing day (29-31) kept through shorter months: Jan 31 → Feb 28 → Mar 31 */
  day?: number;
};

export const OTHER_EXP = 'c_other';
export const OTHER_INC = 'c_other_in';

export const DEFAULT_CATS: Category[] = [
  { id: 'c_food', key: 'food', icon: 'cart', color: '#3DDC97', kind: 'exp' },
  { id: 'c_cafe', key: 'cafe', icon: 'cafe', color: '#FF7A45', kind: 'exp' },
  { id: 'c_transport', key: 'transport', icon: 'bus', color: '#5AA9FF', kind: 'exp' },
  { id: 'c_fuel', key: 'fuel', icon: 'car', color: '#41E0E0', kind: 'exp' },
  { id: 'c_home', key: 'home', icon: 'home', color: '#FFB547', kind: 'exp' },
  { id: 'c_bills', key: 'bills', icon: 'flash', color: '#C6FF3D', kind: 'exp' },
  { id: 'c_mobile', key: 'mobile', icon: 'phone-portrait', color: '#8FB3FF', kind: 'exp' },
  { id: 'c_health', key: 'health', icon: 'medkit', color: '#FF5A6A', kind: 'exp' },
  { id: 'c_clothes', key: 'clothes', icon: 'shirt', color: '#B98CFF', kind: 'exp' },
  { id: 'c_fun', key: 'fun', icon: 'game-controller', color: '#FF7AA8', kind: 'exp' },
  { id: 'c_subs', key: 'subs', icon: 'repeat', color: '#E08CFF', kind: 'exp' },
  { id: 'c_gifts', key: 'gifts', icon: 'gift', color: '#FFD447', kind: 'exp' },
  { id: 'c_edu', key: 'edu', icon: 'school', color: '#7AE1FF', kind: 'exp' },
  { id: 'c_pets', key: 'pets', icon: 'paw', color: '#D9A066', kind: 'exp' },
  { id: OTHER_EXP, key: 'other', icon: 'ellipsis-horizontal', color: '#8B90A0', kind: 'exp' },
  { id: 'c_side', key: 'side', icon: 'briefcase', color: '#3DDC97', kind: 'inc' },
  { id: 'c_gift_in', key: 'giftIn', icon: 'gift', color: '#FFD447', kind: 'inc' },
  { id: 'c_refund', key: 'refund', icon: 'arrow-undo', color: '#5AA9FF', kind: 'inc' },
  { id: OTHER_INC, key: 'otherIn', icon: 'ellipsis-horizontal', color: '#8B90A0', kind: 'inc' },
];
export const CAT_ICONS = [
  'cart', 'cafe', 'restaurant', 'pizza', 'beer', 'bus', 'car', 'bicycle', 'airplane', 'train', 'home', 'flash', 'water', 'phone-portrait', 'wifi',
  'medkit', 'fitness', 'shirt', 'cut', 'game-controller', 'film', 'musical-notes', 'repeat', 'gift', 'school', 'book', 'paw', 'heart',
  'happy', 'construct', 'hammer', 'tv', 'laptop', 'card', 'cash', 'briefcase', 'wallet', 'trending-up', 'arrow-undo', 'ellipsis-horizontal',
];
export const CAT_COLORS = ['#3DDC97', '#FF7A45', '#5AA9FF', '#41E0E0', '#FFB547', '#C6FF3D', '#8FB3FF', '#FF5A6A', '#B98CFF', '#FF7AA8', '#E08CFF', '#FFD447', '#7AE1FF', '#D9A066', '#8B90A0'];

/** Built-in merchant keywords (lower case, Latin + Cyrillic) -> category key. More specific first. */
const KEYWORDS: [string, string[]][] = [
  ['transport', ['metropoliten', 'метрополітен']],
  ['cafe', ['bolt food', 'uber eats', 'glovo', 'mcdonald', 'макдональдз', 'kfc', 'starbucks', 'aroma kava', 'арома кава', 'lviv croissant', 'львівські круасани', 'puzata', 'пузата', 'domino', 'pizza', 'піца', 'піцер', 'sushi', 'суші', 'burger', 'бургер', 'coffee', 'кава', 'кавярн', 'cafe', 'кафе', 'restaurant', 'ресторан', 'bar ', 'pub', 'паб', 'kebab', 'шаурм', 'shawarma', 'один в каное', 'one love', 'salateira', 'сушия', 'sushiya', 'mafia', 'мафія', 'dominos', 'subway', 'pizzeria', 'bakery', 'пекарн', 'khlib', 'хліб']],
  ['food', ['atb', 'атб', 'silpo', 'сільпо', 'novus', 'новус', 'auchan', 'ашан', 'metro', 'метро', 'fora', 'фора', 'varus', 'варус', 'eko market', 'еко маркет', 'ekomarket', 'nash kray', 'наш край', 'lidl', 'biedronka', 'rost', 'рост', 'tavria', 'таврія', 'velmart', 'вельмарт', 'spar', 'спар', 'kopiyka', 'копійка', 'billa', 'kaufland', 'aldi', 'tesco', 'carrefour', 'walmart', 'target', 'rukavychka', 'рукавичка', 'thrash', 'траш', 'le silpo', 'blyzenko', 'близенько', 'market', 'маркет', 'grocery', 'supermarket', 'супермаркет', 'продукти', 'zakaz', 'myasna', 'мясна', 'мясн']],
  ['transport', ['uklon', 'уклон', 'bolt', 'uber', 'ontaxi', 'taxi', 'таксі', 'ukrzaliznytsia', 'укрзалізниц', 'uz.gov', 'flixbus', 'wizz', 'ryanair', 'metropoliten', 'метрополітен', 'kyiv smart card', 'transport', 'транспорт', 'parking', 'паркінг', 'парковк', 'bus', 'автобус', 'blablacar']],
  ['fuel', ['wog', 'вог', 'okko', 'окко', 'socar', 'сокар', 'upg', 'shell', 'klo', 'кло', 'bp ', 'orlen', 'avias', 'авіас', 'amic', 'амік', 'brsm', 'брсм', 'ukrnafta', 'укрнафта', 'азс', 'fuel', 'пальне', 'petrol', 'gas station']],
  ['bills', ['yasno', 'ясно', 'dtek', 'дтек', 'naftogaz', 'нафтогаз', 'gazmerezhi', 'газмереж', 'vodokanal', 'водоканал', 'oblenergo', 'обленерго', 'kyivenergo', 'київенерго', 'komunal', 'комунал', 'osbb', 'осбб', 'zhek', 'жек', 'utility', 'electric']],
  ['mobile', ['kyivstar', 'київстар', 'vodafone', 'водафон', 'lifecell', 'лайфсел', 'volia', 'воля', 'triolan', 'тріолан', 'ukrtelecom', 'укртелеком', 'internet', 'інтернет', 'datagroup', 'lanet', 'ланет']],
  ['subs', ['netflix', 'spotify', 'apple.com', 'icloud', 'apple music', 'youtube', 'google *', 'google play', 'megogo', 'мегого', 'sweet.tv', 'sweet tv', 'chatgpt', 'openai', 'claude', 'anthropic', 'disney', 'hbo', 'patreon', 'twitch', 'discord', 'telegram premium', 'adobe', 'microsoft', 'xbox game pass', 'playstation plus', 'kyivstar tv', 'takflix', 'boosty']],
  ['health', ['apteka', 'аптек', 'pharm', 'фармац', 'podorozhnyk', 'подорожник', 'anc', 'анц', 'znahar', 'знахар', 'dobrobut', 'добробут', 'medikom', 'медіком', 'synevo', 'синево', 'dila', 'діла', 'clinic', 'клінік', 'стоматолог', 'dental', 'лікар', 'doctor', '911']],
  ['clothes', ['zara', 'h&m', 'reserved', 'lc waikiki', 'intertop', 'інтертоп', 'sinsay', 'answear', 'bershka', 'pull&bear', 'stradivarius', 'nike', 'adidas', 'puma', 'new balance', 'decathlon', 'colin', 'mango', 'cropp', 'house', 'massimo dutti', 'uniqlo', 'одяг', 'взуття', 'shoes', 'makeup', 'eva', 'єва', 'prostor', 'простор', 'watsons', 'brocard', 'брокард']],
  ['fun', ['steam', 'playstation', 'psn', 'xbox', 'nintendo', 'epic games', 'multiplex', 'мультиплекс', 'planeta kino', 'планета кіно', 'кінотеатр', 'cinema', 'кіно', 'concert', 'концерт', 'karabas', 'карабас', 'concert.ua', 'kontramarka', 'bowling', 'боулінг', 'club', 'клуб', 'game']],
  ['home', ['epicentr', 'епіцентр', 'nova liniya', 'нова лінія', 'jysk', 'ikea', 'leroy', 'foxtrot', 'фокстрот', 'comfy', 'комфі', 'rozetka', 'розетка', 'allo', 'алло', 'eldorado', 'moyo', 'мойо', 'citrus', 'цитрус', 'aliexpress', 'temu', 'amazon', 'prom.ua', 'olx', 'fixprice', 'fix price', 'аврора', 'avrora', 'господар']],
  ['pets', ['masterzoo', 'мастерзоо', 'zoo', 'зоо', 'royal canin', 'vet', 'ветерин']],
  ['edu', ['prometheus', 'coursera', 'udemy', 'duolingo', 'skillshare', 'книгарня', 'yakaboo', 'якабу', 'vivat', 'віват', 'book', 'school', 'школа', 'univer', 'універ', 'курс']],
  ['gifts', ['gift', 'подарун', 'flowers', 'квіти', 'flowwow', 'kvity']],
];

const L = 'a-z0-9а-яіїєґё';
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wholeWord = (padded: string, w: string) => new RegExp(`[^${L}]${esc(w)}[^${L}]`).test(padded);

export const normMerchant = (m: string) => m.toLowerCase().replace(/[«»"'’ʼ‘`]/g, '').replace(/\s+/g, ' ').trim();

/** Category for a merchant: the user's rules win, then the built-in keywords; null when unknown. */
export function guessCategory(merchant: string, rules: Rule[], cats: Category[]): string | null {
  const m = normMerchant(merchant);
  if (!m) return null;
  const ids = new Set(cats.map(c => c.id));
  rules = rules.map(r => ({ ...r, match: normMerchant(r.match) }));
  const exact = rules.find(r => r.match === m && ids.has(r.catId));
  if (exact) return exact.catId;
  const part = rules.filter(r => r.match.length >= 3 && m.includes(r.match) && ids.has(r.catId)).sort((a, b) => b.match.length - a.match.length)[0];
  if (part) return part.catId;
  const padded = ` ${m} `;
  for (const [key, words] of KEYWORDS) {
    const cat = cats.find(c => c.key === key);
    if (!cat) continue;
    for (const w of words) {
      const k = w.trim();
      // short keywords must match a whole word (so "bp" does not hit "bpx", "рост" not "простор")
      if (k.length <= 4 ? wholeWord(padded, k) : m.includes(k)) return cat.id;
    }
  }
  return null;
}

/** Parses "123,45", "₴1 234.50", "-99 UAH" etc. into a positive number. */
export function parseAmount(v: unknown): number {
  if (typeof v === 'number') return Math.abs(v);
  if (typeof v !== 'string') return 0;
  let s = v.replace(/[^\d.,-]/g, '').replace(/^-/, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  else if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "1.234 €"
  const n = parseFloat(s);
  return isFinite(n) ? Math.abs(n) : 0;
}

export function nextDate(key: string, period: SubPeriod, billDay?: number): string {
  const d = fromKey(key);
  if (period === 'week') return dayKey(addDays(d.getTime(), 7));
  const day = billDay ?? Number(key.slice(8));
  const y = d.getFullYear() + (period === 'year' ? 1 : 0);
  const m = d.getMonth() + (period === 'month' ? 1 : 0);
  const last = new Date(y, m + 1, 0).getDate();
  return dayKey(new Date(y, m, Math.min(day, last)));
}
export const monthlyCost = (s: Sub) => (s.period === 'month' ? s.amount : s.period === 'year' ? s.amount / 12 : (s.amount * 52) / 12);

/** Expenses created for subscriptions that are due (next <= today); returns new txns and updated subs. */
export function postDueSubs(subs: Sub[], today = dayKey(Date.now())): { txns: Txn[]; subs: Sub[] } {
  const txns: Txn[] = [];
  const out = subs.map(s => {
    let next = s.next; let guard = 0;
    const day = s.day ?? Number(s.next.slice(8));
    if (!s.active || !s.auto) {
      // paused or reminder-only: move past dates on without recording, so resuming doesn't add months of old payments
      while (next < today && guard++ < 1000) next = nextDate(next, s.period, day);
      return next === s.next ? s : { ...s, next, day };
    }
    while (next <= today && guard++ < 60) {
      const d = fromKey(next); d.setHours(9, 0, 0, 0);
      txns.push({ id: `sub_${s.id}_${next}`, ts: d.getTime(), amount: s.amount, kind: 'exp', catId: s.catId, merchant: s.name, note: '', source: 'sub', subId: s.id });
      next = nextDate(next, s.period, day);
    }
    return next === s.next ? s : { ...s, next, day };
  });
  return { txns, subs: out };
}

const DAY = 86400e3;
/** Is `x` the real payment of a subscription recorded (or due) as `s`? Same name, close date, close amount. */
export function sameSubPayment(s: { merchant: string; amount: number; ts: number }, x: { merchant: string; amount: number; ts: number; kind?: TxnKind; origCur?: string }): boolean {
  if ((x.kind ?? 'exp') !== 'exp' || Math.abs(x.ts - s.ts) > 3 * DAY) return false;
  const a = normMerchant(s.merchant), b = normMerchant(x.merchant);
  if (Math.min(a.length, b.length) < 3 || !(a.includes(b) || b.includes(a))) return false;
  // the exchange rate moves the price of a foreign subscription
  return Math.abs(x.amount - s.amount) <= s.amount * (x.origCur ? 0.3 : 0.15);
}

/** Merchants charged in 2+ different months with a similar amount: likely subscriptions. */
export function detectSubs(txns: Txn[], subs: Sub[], now = Date.now()): { merchant: string; amount: number; catId: string; last: number }[] {
  const since = addDays(now, -120);
  const known = new Set(subs.map(s => normMerchant(s.name)));
  const by = new Map<string, Txn[]>();
  for (const x of txns) {
    if (x.kind !== 'exp' || x.ts < since || x.source === 'sub' || !x.merchant.trim()) continue;
    const k = normMerchant(x.merchant);
    if (known.has(k)) continue;
    by.set(k, [...(by.get(k) ?? []), x]);
  }
  const res: { merchant: string; amount: number; catId: string; last: number }[] = [];
  for (const list of by.values()) {
    const months = new Map<string, Txn>();
    for (const x of list) months.set(dayKey(x.ts).slice(0, 7), x);
    if (months.size < 2 || list.length > months.size * 2) continue;
    const amounts = [...months.values()].map(x => x.amount);
    const avg = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    if (amounts.some(a => Math.abs(a - avg) > avg * 0.15)) continue;
    const last = list.reduce((a, b) => (b.ts > a.ts ? b : a));
    res.push({ merchant: last.merchant, amount: last.amount, catId: last.catId, last: last.ts });
  }
  return res.sort((a, b) => b.amount - a.amount).slice(0, 5);
}
