// Run: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseBankNotification, parsePaymentText } from '../src/bankParse';
import { calcAll, DEFAULT_SETTINGS, fmtMoney, parseNum } from '../src/model';
import { DEFAULT_CATS, guessCategory, nextDate, postDueSubs, Sub } from '../src/money';
import { parseStatement } from '../src/statement';
import { deleteRate, getState, importIncoming, Incoming, load, setState, upsertRate } from '../src/store';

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
test('pay: overtime and weekend', () => {
  const start = new Date(2026, 11, 21, 9).getTime(); // Monday
  const sh = { id: '1', start, end: start + 10 * 3600e3, breakMin: 0, rateId: 'r', note: '', extra: 0 };
  const r = [{ id: 'r', name: '', color: '', history: [{ from: '2000-01-01', amount: 100 }] }];
  assert.equal(calcAll([sh], r, { ...DEFAULT_SETTINGS, otEnabled: true }).get('1')!.pay, 1100);
});
