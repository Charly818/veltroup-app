// Run: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isPaymentNotice, parseBankNotification, parsePaymentText } from '../src/bankParse';
import { calcAll, DEFAULT_SETTINGS, fmtMoney, parseNum } from '../src/model';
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
test('chats and bank adverts are not payments', () => {
  const TG = 'org.telegram.messenger';
  assert.equal(isPaymentNotice('Ч@ТИК', 'з Ч@ТИК с 45,13 ₴', TG, false), false);
  assert.equal(isPaymentNotice('Мама', 'оплата 500 грн *1234', TG, false), false);
  assert.equal(isPaymentNotice('Shop', 'Навушники 500 грн', 'com.shop', false), false);
  for (const s of ['Оплачуйте товар частинами від 354 ₴ на місяць', 'Оплачуйте товар частинами. 354 ₴ × 3', 'Знижка до 500 ₴ на все', 'Отримайте 100 ₴ за друга', 'Buy now, pay later: $50']) assert.equal(isPaymentNotice('monobank', s, 'com.ftband.mono', true), false, s);
  const real: [string, string][] = [['monobank', 'Оплата частинами −354 ₴ Rozetka'], ['MAGAZYN', '334,55 ₴ with Visa ••1218'], ['MAGAZYN', '334,55 ₴'], ['MAGAZYN', 'Картка 1218 334,55 грн'], ['MAGAZYN', '1218\n334,55₴'], ['Bank', 'Paid £12.40 at Tesco'], ['АТБ', '−149,00₴ Баланс 1 000,00₴'], ['АТБ', '−149 ₴. Отримайте кешбек у грудні']];
  for (const [a, b] of real) for (const known of [true, false]) assert.equal(isPaymentNotice(a, b, 'com.some.bank', known), true, b);
});
test('card digits and shop names', () => {
  const p = (a: string, b: string) => { const x = parseBankNotification(a, b)!; return [x.amount, x.merchant]; };
  for (const s of ['Visa ••1218 334,55 ₴', 'Visa ··1218 334,55 ₴', 'Картка 1218 334,55 грн', '1218\n334,55₴', '334,55 ₴ with Visa •••• 1218']) assert.deepEqual(p('MAGAZYN', s), [334.55, 'MAGAZYN'], s);
  assert.deepEqual(p('Приват24', 'Оплата карткою *1218 SILPO 149.00 UAH'), [149, 'SILPO']);
  assert.deepEqual(p('Приват24', 'Оплата карткою Visa *1218 SILPO 149.00 UAH'), [149, 'SILPO']);
  assert.deepEqual(p('Paid with card', '149 ₴ MAGAZYN'), [149, 'MAGAZYN']);
  assert.deepEqual(p('monobank', '−149,00₴ Баланс 1 000,00₴'), [149, 'monobank']);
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
  const n = (app: string, h: number, merchant: string, ts = T): Incoming => ({ id: `${app}_${ts}_${h}`, ts, amount: 334.55, merchant, kind: 'exp', source: 'notif' });
  const shops = () => getState().txns.map(x => x.merchant);
  const reset = () => setState(() => ({ txns: [], subs: [], seen: [] }));
  reset(); importIncoming([n('bank', 1, ''), n('wallet', 2, 'MAGAZYN')]); assert.deepEqual(shops(), ['MAGAZYN']);
  reset(); importIncoming([n('bank', 1, 'monobank')]); importIncoming([n('wallet', 2, 'MAGAZYN', T + 2000)]); assert.deepEqual(shops(), ['MAGAZYN']);
  reset(); importIncoming([n('wallet', 2, 'MAGAZYN')]); importIncoming([n('bank', 1, 'monobank')]); assert.deepEqual(shops(), ['MAGAZYN']);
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
