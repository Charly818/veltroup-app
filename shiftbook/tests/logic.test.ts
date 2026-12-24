// Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { bankName, CHAT_APP_RE, isPaymentNotice, parseBankNotification, parsePaymentText } from '../src/bankParse';
import { breakFromText, breakText, calcAll, DEFAULT_SETTINGS, finishTimer, fmtBreak, fmtMoney, parseNum, shiftEnd, startTimer, toggleBreak, workedMs } from '../src/model';
import { DEFAULT_CATS, guessCategory, nextDate, postDueSubs, Sub } from '../src/money';
import { convertRows, markDups, parseStatement } from '../src/statement';
import { deleteRate, getState, postSubs, upsertSub, upsertTxn, importIncoming, Incoming, load, setState, upsertRate } from '../src/store';

const pay = (s: string) => { const p = parsePaymentText(s); return p && [p.amount, p.cur, p.merchant]; };
const note = (title: string, text: string) => parseBankNotification(title, text)?.amount ?? null;

test('amounts with thousands separators', () => {
  assert.deepEqual(pay('$1,234.50 at Amazon'), [1234.5, 'USD', 'Amazon']);
  assert.deepEqual(pay('1,234.50 USD Amazon'), [1234.5, 'USD', 'Amazon']);
  assert.deepEqual(pay('1.234,50 € Lidl'), [1234.5, 'EUR', 'Lidl']);
  assert.deepEqual(pay('1 234 567,50 ₴ АТБ'), [1234567.5, 'UAH', 'АТБ']);
  assert.deepEqual(pay('£2,000 Rent'), [2000, 'GBP', 'Rent']);
  assert.equal(pay('1,234.50')![0], 1234.5);
  assert.equal(pay('150')![0], 150);
  assert.equal(pay('150,5')![0], 150.5);
  assert.equal(pay('$10.80 (431.20 грн) Steam')![0], 431.2);
});
test('card numbers, times and dates are not part of the amount', () => {
  assert.equal(note('Картка *1234', '500.00 грн АТБ. Баланс 1000 грн'), 500);
  assert.equal(note('ПУМБ', 'Оплата *1234 500 грн Сільпо'), 500);
  assert.equal(note('Карта *1234', '₴500 АТБ'), 500);
  assert.equal(note('monobank', '12:30 150 грн АТБ'), 150);
  assert.equal(note('monobank', '21.12 150 грн АТБ'), 150);
});
test('what counts as a payment', () => {
  assert.equal(note('Revolut', '£20 Foo Limited'), 20);
  assert.equal(note('monobank', 'АТБ −125,00₴ Кешбек 1,25₴'), 125);
  assert.equal(note('monobank', '+50₴ кешбек'), null);
  assert.equal(note('ПриватБанк', 'Код 1234 для 500 грн'), null);
  assert.equal(note('ПриватБанк', 'Кредитний ліміт 5000 грн'), null);
  assert.equal(note('monobank', 'Оплату 500 грн відхилено'), null);
});
// [title, text, sum, shop]
const REAL: [string, string, number, string][] = [
  // monobank style: an emoji, the sum, the shop
  ['monobank', '🛒 334,55₴ MAGAZYN\nБаланс 1 000,00₴', 334.55, 'MAGAZYN'], ['🛒 334,55₴', 'MAGAZYN\nБаланс 1 000,00₴', 334.55, 'MAGAZYN'], ['🛒 MAGAZYN', '334,55₴', 334.55, 'MAGAZYN'],
  ['monobank', '🛒 149₴', 149, ''], ['monobank', '☕️ 55.00₴ Aroma Kava. Баланс 1 234.56₴', 55, 'Aroma Kava'], ['monobank', '💳 -149.00₴\nСільпо\nБаланс 20.00₴', 149, 'Сільпо'], ['monobank', '👨‍👩‍👧 120₴ Іграшки', 120, 'Іграшки'],
  // card digits next to the sum
  ['MAGAZYN', 'Visa ••1218 334,55 ₴', 334.55, 'MAGAZYN'], ['MAGAZYN', '334,55 ₴ · Visa ·· 1218', 334.55, 'MAGAZYN'], ['MAGAZYN', '334,55 ₴ with Visa •••• 1218', 334.55, 'MAGAZYN'], ['MAGAZYN', '1218\n334,55₴', 334.55, 'MAGAZYN'], ['MAGAZYN', 'Картка 1218 334,55 грн', 334.55, 'MAGAZYN'],
  ['Приват24', 'Оплата карткою Visa *1218 SILPO 149.00 UAH', 149, 'SILPO'], ['Приват24', '149.00UAH Продукти: SILPO, Київ\n5*18 12:01\nБал. 20.00UAH', 149, 'Продукти: SILPO, Київ'], ['ПУМБ', 'Покупка 149,00 UAH. Картка *1218. SILPO KYIV. Доступно 1 000,00 UAH', 149, 'SILPO KYIV'],
  ['Списання з картки', '149 ₴ SILPO. Доступно 50 ₴', 149, 'SILPO'], ['monobank', 'Оплата 149,00₴\nСума: 149,00₴\nМагазин АТБ', 149, 'Магазин АТБ'],
  // a real charge next to the same words an advert uses
  ['monobank', 'Оплата частинами −354 ₴ Rozetka', 354, 'Rozetka'], ['monobank', 'Оплата частинами Rozetka 354 ₴. Наступний платіж 23.01', 354, 'Rozetka'], ['monobank', 'Оплата 149 ₴ SILPO. Отримайте кешбек', 149, 'SILPO'], ['АТБ', '−149 ₴. Отримайте кешбек у грудні', 149, 'АТБ'], ['monobank', '−149₴ Сільпо. Кредитний ліміт 5 000 ₴', 149, 'Сільпо'],
  ['Revolut', 'You spent €12.40 at Netflix', 12.4, 'Netflix'], ['Netflix', 'Paid €12.40 with card ending 1218', 12.4, 'Netflix'], ['Wise', 'You sent 50 EUR to Ivan', 50, 'Ivan'], ['mBank', 'Zakup 45,13 zł BIEDRONKA. Karta *1218', 45.13, 'BIEDRONKA'],
  // the title is only a word for the operation, the shop is in the text; "New Balance" is a shop
  ['Рахунок оплачено', '334,55 ₴ · MAGAZYN', 334.55, 'MAGAZYN'], ['Щомісячний платіж за частинами', '354 ₴ списано. Rozetka', 354, 'Rozetka'], ['Кредит погашено', '500 ₴', 500, 'Кредит погашено'], ['Приват24', '-1 218,00 UAH Rozetka. Бал. 334,55 UAH', 1218, 'Rozetka'],
  ['👟 −3 499.00₴', 'New Balance\nБаланс 1 020.45₴', 3499, 'New Balance'], ['📱 Поповнення мобільного', '−100.00₴', 100, 'Поповнення мобільного'], ['Megogo', 'Оплата 149 ₴ за місяць', 149, 'Megogo'], ['monobank', 'Списано 354 ₴. Rozetka. Залишилось 2 платежі', 354, 'Rozetka'],
];
const NOT_PAID: [string, string][] = [
  ['monobank', 'Оплачуйте товар частинами від 354 ₴ на місяць'], ['Оплачуйте товар частинами', '354 ₴ × 3 платежі'], ['Оплачуйте товар частинами', '−354 ₴ щомісяця'], ['monobank', 'Розбий покупку на частини: 354 ₴ на місяць'], ['monobank', 'Оплата частинами від 354 ₴. Оформіть зараз'],
  ['ПриватБанк', 'Знижка до 500 ₴ на все'], ['ПриватБанк', 'Отримайте 100 ₴ на картку *1218'], ['monobank', 'Запроси друга й отримай 50 ₴'], ['monobank', 'Вам доступний кредит 50 000 ₴'], ['monobank', 'Ваш ліміт збільшено до 50 000 ₴'], ['Revolut', 'Buy now, pay later: $50'], ['Revolut', 'Invite friends and get $10'],
  ['monobank', 'Наступний платіж 354 ₴ буде списано 25.12'], ['monobank', '340 ₴ буде списано завтра з картки *1218'], ['monobank', 'Іван просить 500 ₴'], ['Приват24', 'Рахунок до сплати 450 грн'], ['Revolut', 'Upcoming payment: €9.99 Spotify'], ['monobank', 'Баланс 1 000 ₴'],
  // reports, goals, limits
  ['Виписка за листопад', 'Витрати 12 500 ₴, надходження 20 000 ₴'], ['Ви витратили 12 450 ₴', 'у листопаді'], ['You spent €340 this week', ''], ['Ваш кешбек за місяць', '120,50 ₴'], ['Збір на дрони', 'Долучайтесь: ціль 50 000 ₴'], ['Банка «Відпустка»', 'Накопичено 5 000 ₴ з 10 000 ₴'], ['monobank', 'Новий кредитний ліміт — 50 000 ₴'], ['monobank', 'Кредит 50 000 ₴ вже чекає'],
];
test('real payments: sum and shop', () => {
  for (const [a, b, sum, shop] of REAL) {
    const x = parseBankNotification(a, b)!;
    assert.deepEqual([x.amount, x.merchant, x.kind, isPaymentNotice(a, b, 'com.ftband.mono', true)], [sum, shop, 'exp', true], `${a} | ${b}`);
  }
  assert.deepEqual(['+500 ₴ Від: Іван', 'Зараховано 15 000 ₴. Зарплата'].map(t => [isPaymentNotice('monobank', t), parseBankNotification('monobank', t)!.kind, parseBankNotification('monobank', t)!.merchant]), [[true, 'inc', 'Іван'], [true, 'inc', 'Зарплата']]);
});
test('adverts, reminders and chats are not payments', () => {
  for (const [a, b] of NOT_PAID) for (const known of [true, false]) assert.equal(isPaymentNotice(a, b, 'com.ftband.mono', known), false, `${a} | ${b}`);
  for (const app of ['org.telegram.messenger', 'org.thunderdog.challegram', 'com.viber.voip', 'com.whatsapp', 'com.google.android.gm', 'jp.naver.line.android']) assert.equal(isPaymentNotice('Мама', 'оплата −500 грн *1234', app, false), false, app);
  // "read all apps": shops and delivery only count when they say the money was taken
  for (const [a, b] of [['Анна', 'з Ч@ТИК с 45,13 ₴'], ['Нова пошта', 'Посилка прибула. До сплати 450 грн'], ['Rozetka', 'Навушники 500 грн'], ['OLX', 'Нова ціна: 2 500 грн'], ['Bolt', 'Поїздка 120 ₴, водій чекає']]) assert.equal(isPaymentNotice(a, b, 'com.some.shop', false), false, b);
  for (const [a, b] of [['Нова пошта', 'Оплачено 85 ₴'], ['MAGAZYN', '334,55 ₴'], ['MAGAZYN', 'Visa ••1218 334,55 ₴'], ['Bank', 'Paid £12.40 at Tesco']]) assert.equal(isPaymentNotice(a, b, 'com.some.shop', false), true, b);
  assert.equal(isPaymentNotice('X', '20 ₴ Кава', 'com.some.bank', false), true);
});
test('the Android service filters the same apps', () => {
  const kt = readFileSync('modules/bank-notifs/android/src/main/java/com/ch4r1y/banknotifs/BankNotificationService.kt', 'utf8');
  assert.equal(kt.match(/CHAT = Regex\("""(.*?)"""/)![1], CHAT_APP_RE.source);
  const apps = kt.match(/APPS = setOf\(([\s\S]*?)\n\s*\)/)![1].match(/"[a-z0-9._]+"/gi)!.map(a => a.slice(1, -1));
  assert.ok(apps.length > 30, String(apps.length)); assert.deepEqual(apps.filter(a => CHAT_APP_RE.test(a)), []);
  assert.equal(CHAT_APP_RE.test('com.google.android.gms'), false); // Google Play services post the tap-to-pay receipt on some phones
});
test('subscriptions', () => {
  assert.equal(nextDate(nextDate('2027-01-31', 'month', 31), 'month', 31), '2027-03-31');
  const s: Sub = { id: 's', name: 'N', amount: 1, catId: 'c', period: 'month', next: '2026-10-31', active: true, auto: true };
  const r = postDueSubs([s], '2027-03-31');
  assert.deepEqual(r.txns.map(x => x.id.slice(-10)), ['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  const paused = postDueSubs([{ ...s, active: false }], '2027-03-15');
  assert.equal(paused.txns.length, 0);
  assert.equal(paused.subs[0].next, '2027-03-31');
  const today = postDueSubs([{ ...s, auto: false, next: '2027-03-15' }], '2027-03-15');
  assert.equal(today.subs[0].next, '2027-03-15');
});
test('categories ignore the kind of apostrophe', () => {
  for (const m of ["Кав'ярня", 'Кав’ярня Лама']) assert.equal(guessCategory(m, [], DEFAULT_CATS), 'c_cafe');
  assert.equal(guessCategory('Кав’ярня', [{ match: 'кав’ярня', catId: 'c_fun' }], DEFAULT_CATS), 'c_fun');
});
test('numbers', () => {
  assert.equal(fmtMoney(0.3 - (0.1 + 0.2), '₴').replace(/\s/g, ' '), '0 ₴');
  assert.equal(fmtMoney(-1234.999, '₴').replace(/\s/g, ' '), '−1 235 ₴');
  assert.equal(parseNum('1,234.50'), 1234.5);
  assert.equal(parseNum('1 234,5'), 1234.5);
  assert.equal(parseNum(''), 0);
});
test('statement: declined rows skipped, one saved payment hides one line', () => {
  const row = (time: string, m: string, a: string, st: string) => `Card Payment,Current,2026-12-01 ${time},2026-12-02 10:00:00,${m},${a},0.00,EUR,${st},10\n`;
  const csv = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n'
    + row('10:00:00', 'Bus', '-8.00', 'COMPLETED') + row('18:00:00', 'Bus', '-8.00', 'COMPLETED') + row('11:00:00', 'Tesco', '-50.00', 'REVERTED');
  const bytes = new TextEncoder().encode(csv);
  const saved: any = [{ id: 'auto_1', ts: new Date(2026, 11, 1, 10).getTime(), amount: 8, kind: 'exp', catId: 'x', merchant: 'Bus', note: '', source: 'applepay' }];
  const rows = parseStatement(bytes, saved, [], DEFAULT_CATS).rows;
  assert.deepEqual(rows.map(r => [new Date(r.ts).getHours(), r.dup, r.selected]), [[18, false, true], [10, true, false]]);
  const again = parseStatement(bytes, rows.map(r => ({ ...saved[0], id: r.key, ts: r.ts, source: 'manual' })), [], DEFAULT_CATS).rows;
  assert.ok(again.every(r => r.dup));
});
test('store: repeated notifications, deleted rate, unreadable journal', async () => {
  await load();
  const n = (id: string, ts: number, amount = 125): Incoming => ({ id, ts, amount, merchant: 'АТБ', kind: 'exp', source: 'notif' });
  const T = Date.now();
  assert.equal(importIncoming([n(`com.ftband.mono_${T}_11`, T), n(`com.google.android.apps.walletnfcrel_${T + 2000}_22`, T + 2000)]), 1);
  assert.equal(importIncoming([n(`com.ftband.mono_${T + 5000}_11`, T + 5000)]), 0); // same text posted again
  assert.equal(importIncoming([n(`com.ftband.mono_${T + 9000}_33`, T + 9000)]), 1); // second purchase in the same app
  assert.equal(importIncoming([n(`com.google.android.apps.walletnfcrel_${T + 9000}_44`, T + 9000, 60)]), 1);
  for (const id of ['a', 'b']) upsertRate({ id, name: id, color: '#fff', history: [{ from: '2000-01-01', amount: 100 }] });
  setState(() => ({ active: { start: T, rateId: 'a', note: '', breakMs: 0, breakStart: null } }));
  deleteRate('a');
  assert.equal(getState().active!.rateId, 'b');
  const m = (AsyncStorage as any)._m as Map<string, string>;
  m.set('shiftbook:v1', '{"shifts":[{'); await load();
  assert.equal(m.get('shiftbook:v1:broken'), '{"shifts":[{');
});
test('one payment from the bank and the wallet keeps the shop name', () => {
  const T = Date.now();
  const n = (app: string, h: number, merchant: string, ts = T): Incoming => ({ id: `${app}_${ts}_${h}`, ts, amount: 334.55, merchant, note: merchant ? '' : bankName('com.ftband.mono', ''), kind: 'exp', source: 'notif' });
  const shops = () => getState().txns.map(x => [x.merchant, x.note]);
  const reset = () => setState(() => ({ txns: [], subs: [], seen: [] }));
  reset(); importIncoming([n('bank', 1, '')]); assert.deepEqual(shops(), [['', 'monobank']]);
  reset(); importIncoming([n('bank', 1, ''), n('wallet', 2, 'АТБ')]); assert.deepEqual(shops(), [['АТБ', '']]);
  assert.equal(getState().txns[0].catId, 'c_food');
  reset(); importIncoming([n('bank', 1, '')]); importIncoming([n('wallet', 2, 'АТБ', T + 2000)]); assert.deepEqual(shops(), [['АТБ', '']]);
  assert.deepEqual([getState().txns[0].catId, getState().txns[0].review], ['c_food', false]);
  reset(); importIncoming([n('wallet', 2, 'АТБ')]); importIncoming([n('bank', 1, '', T + 2000)]); assert.deepEqual(shops(), [['АТБ', '']]);
});
test('subscription and the notification about it count once', () => {
  const now = Date.now(); const day = (n: number) => { const d = new Date(now + n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const sub = (id: string, name: string): Sub => ({ id, name, amount: 200, catId: 'c_subs', period: 'month', next: day(-1), active: true, auto: true });
  const cap = (id: string, merchant: string, amount: number, extra = {}): Incoming => ({ id, ts: now, amount, merchant, kind: 'exp', source: 'applepay', ...extra });
  const of = (m: string) => getState().txns.filter(x => x.merchant.toLowerCase().includes(m));
  setState(() => ({ txns: [], subs: [], seen: [] }));
  // recorded by the subscription first, captured later: the real amount replaces it
  upsertSub(sub('a', 'Netflix')); postSubs(); assert.equal(of('netflix').length, 1);
  importIncoming([cap('n1', 'NETFLIX.COM', 230, { origAmount: 5.2, origCur: 'USD' })]);
  assert.deepEqual(of('netflix').map(x => [x.amount, x.subId, x.catId, x.origCur]), [[230, 'a', 'c_subs', 'USD']]);
  importIncoming([cap('n2', 'Netflix.com', 230, { ts: now + 36e5 })]); assert.equal(of('netflix').length, 2); // a separate later payment stays
  // captured first, due later
  importIncoming([cap('s1', 'Spotify AB', 200)]); upsertSub(sub('b', 'Spotify')); postSubs();
  assert.deepEqual(of('spotify').map(x => [x.amount, x.subId]), [[200, 'b']]);
  // other shop, or a very different amount: both stay
  upsertSub(sub('c', 'Megogo')); postSubs(); importIncoming([cap('m1', 'Megogo', 900), cap('m2', 'АТБ', 200)]);
  assert.equal(of('megogo').length, 2);
});
test('statement currency', async () => {
  const p = (csv: string) => parseStatement(new TextEncoder().encode(csv), [], [], DEFAULT_CATS).rows;
  const rev = p('Type,Started Date,Description,Amount,Currency,State\nCard Payment,2026-12-01 10:00:00,Tesco,-10.00,EUR,COMPLETED\nCard Payment,2026-12-01 11:00:00,Lidl,-3.00,UAH,COMPLETED\n');
  assert.deepEqual(rev.map(r => r.cur), ['UAH', 'EUR']);
  const mono = 'Дата i час операції;Деталі операції;MCC;Сума в валюті картки (UAH);Сума в валюті операції;Валюта\n01.12.2026 10:00:00;Steam;5816;-431,20;-10,80;USD\n';
  assert.deepEqual(p(mono).map(r => [r.amount, r.cur]), [[431.2, 'UAH']]);
  assert.deepEqual(p(mono.replace('(UAH)', '(USD)')).map(r => r.cur), ['USD']);
  assert.deepEqual(p('Дата;Опис операції;Сума в валюті картки;Валюта картки;Сума в валюті транзакції;Валюта транзакції\n01.12.2026;АТБ;-50,00;UAH;-1,00;EUR\n').map(r => r.cur), ['UAH']);
  assert.deepEqual(p('Дата;Опис;Сума\n01.12.2026;АТБ;-50,00\n').map(r => r.cur), [undefined]);
  assert.equal(await convertRows(rev, 'UAH', async a => a * 50), true);
  assert.deepEqual(rev.map(r => [r.amount, r.origAmount, r.origCur]), [[3, undefined, undefined], [500, 10, 'EUR']]);
  const saved: any = [{ id: 'auto_9', ts: rev[1].ts, amount: 498, origAmount: 10, origCur: 'EUR', kind: 'exp', catId: 'x', merchant: 'Tesco', note: '', source: 'applepay' }];
  markDups(rev, saved); assert.deepEqual(rev.map(r => r.dup), [false, true]);
  assert.equal(await convertRows(p('Date,Description,Amount,Currency\n2026-12-01,A,-1.00,EUR\n'), 'UAH', async () => null), false);
});
test('pay: overtime and weekend', () => {
  const start = new Date(2026, 11, 21, 9).getTime(); // Monday
  const sh = { id: '1', start, end: start + 10 * 3600e3, breakMin: 0, rateId: 'r', note: '', extra: 0 };
  const r = [{ id: 'r', name: '', color: '', history: [{ from: '2000-01-01', amount: 100 }] }];
  assert.equal(calcAll([sh], r, { ...DEFAULT_SETTINGS, otEnabled: true }).get('1')!.pay, 1100);
});
test('timer: breaks of any length are taken off, to the second', () => {
  const rate = { id: 'r', name: 'R', color: '#fff', history: [{ from: '2000-01-01', amount: 100 }] };
  const T0 = new Date(2026, 11, 24, 13, 5, 40).getTime(), at = (s: number) => T0 + s * 1000;
  const pay = (sh: any) => calcAll([sh], [rate], DEFAULT_SETTINGS).get(sh.id)!.pay;
  // Anton's recording: 80 s on the clock, three short breaks, 52 s of work = 1,47 at the hourly rate
  let a = startTimer(T0, 'r');
  for (const s of [42, 52, 56, 66, 70, 78]) a = toggleBreak(a, at(s)); // breaks: 42-52, 56-66, 70-78
  assert.equal(workedMs(a, at(80)), 52000);
  const sh = finishTimer(a, at(80), 'x')!;
  assert.equal(Math.round(pay(sh) * 1e6), Math.round((52 / 3600) * 100 * 1e6));
  // 30 min 29 s of break, finished while still on a break
  a = toggleBreak(startTimer(T0, 'r'), at(3600));
  assert.equal(workedMs(a, at(3600 + 1829)), 3600e3);
  assert.equal(Math.round(pay(finishTimer(a, at(3600 + 1829), 'x')) * 1e6), 100e6);
  // the first minute is still thrown away
  assert.equal(finishTimer(startTimer(T0, 'r'), at(59), 'x'), null);
});
test('timer: the clock never goes back after a break', () => {
  const T0 = 1e12;
  const paused = toggleBreak(startTimer(T0, 'r'), T0 + 42000);
  const resumed = toggleBreak(paused, T0 + 47000);
  // the screen may still hold the time of its last tick, from before the pause ended
  for (const tick of [42000, 43500, 47000]) assert.equal(workedMs(resumed, T0 + tick), 42000);
  assert.equal(workedMs(resumed, T0 + 48000), 43000);
  assert.equal(workedMs(paused, T0 + 41000), 42000);
  assert.equal(workedMs(startTimer(T0, 'r'), T0 - 20000), 0);
});
test('break length on screen and in the editor', () => {
  assert.deepEqual([28 / 60, 0.999, 1, 10.48, 30].map(m => fmtBreak(m, 'хв', 'с')), ['28 с', '1 хв', '1 хв', '10 хв', '30 хв']);
  const sh = { start: new Date(2026, 11, 24, 13, 5, 40).getTime(), end: new Date(2026, 11, 24, 13, 7, 0, 300).getTime(), breakMin: 28 / 60 };
  assert.equal(breakText(sh.breakMin), '0.5');
  assert.equal(breakFromText(breakText(sh.breakMin), sh.breakMin), sh.breakMin); // untouched: stays exact
  assert.equal(breakFromText('2', sh.breakMin), 2);
  assert.equal(breakFromText('30', undefined), 30);
  // opening a timer shift and saving it does not cut off the seconds
  assert.equal(shiftEnd(sh.start, sh.end, sh), sh.end);
  // a changed end keeps the date of the start, or goes past midnight
  assert.equal(shiftEnd(sh.start, new Date(2026, 11, 24, 18, 0).getTime(), sh), new Date(2026, 11, 24, 18, 0).getTime());
  assert.equal(shiftEnd(sh.start, new Date(2026, 11, 24, 2, 0).getTime(), sh), new Date(2026, 11, 25, 2, 0).getTime());
});
