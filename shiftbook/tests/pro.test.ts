import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { test } from 'node:test';
import storage from './storage.js';
import { dicts } from '../src/i18n';
import { calcAll, DEFAULT_SETTINGS, Rate, Shift, totals } from '../src/model';
import { periodDays, subPrice } from '../src/monetize/offers';
import { monthReport } from '../src/report';
import { getState, load, setState, usedAutomation } from '../src/store';

const phase = (formattedPrice: string, micros: string, billingPeriod: string, billingCycleCount = 0) => ({ formattedPrice, priceAmountMicros: micros, billingPeriod, billingCycleCount });
const base = { offerTokenAndroid: 'base', displayPrice: '$9.99', pricingPhasesAndroid: { pricingPhaseList: [phase('$9.99', '9990000', 'P1Y')] } };
const trial = { offerTokenAndroid: 'trial', displayPrice: 'Free', pricingPhasesAndroid: { pricingPhaseList: [phase('Free', '0', 'P1W', 1), phase('$9.99', '9990000', 'P1Y')] } };

test('price: the free trial is offered, the regular price is shown', () => {
  assert.deepEqual(subPrice({ subscriptionOffers: [base] }), { price: '$9.99', token: 'base' });
  for (const subscriptionOffers of [[base, trial], [trial, base]]) assert.deepEqual(subPrice({ subscriptionOffers }), { price: '$9.99', trialDays: 7, token: 'trial' });
  assert.deepEqual(subPrice({ displayPrice: '$1.99' }), { price: '$1.99' });
  assert.equal(subPrice({}).price, '');
  assert.deepEqual(['P7D', 'P1W', 'P1M', 'P1W3D', 'x'].map(periodDays), [7, 7, 30, 10, 0]);
});

// ---- who keeps automation for free ----
const m = (storage as any)._m as Map<string, string>;
const start = async (saved: object | null, setUp?: () => boolean) => {
  m.clear();
  setState(() => ({ loaded: false }));
  if (saved) m.set('shiftbook:v1', JSON.stringify(saved));
  await load(setUp);
  return getState().settings.autoFree;
};
const txn = (p: object) => ({ id: 'a', ts: 1, amount: 1, kind: 'exp', catId: 'c_other', merchant: '', note: '', source: 'manual', ...p });
const no = () => false;
test('automation stays free for those who used it before Pro', async () => {
  assert.equal(await start({ txns: [txn({ source: 'notif' })] }, no), true);
  assert.equal(await start({ txns: [txn({ source: 'applepay' })] }, no), true);
  assert.equal(await start({ txns: [txn({ id: 'stmt_2026-12-01T10:00_exp_5_atb' })] }, no), true);
  assert.equal(await start({ txns: [], seen: ['x'] }, no), true); // the captured payment was deleted later
  assert.equal(await start({ txns: [] }, () => true), true); // access granted or widget placed, nothing recorded yet
});
test('automation needs Pro for everyone else', async () => {
  assert.equal(await start(null, () => true), false); // new install
  assert.equal(await start({ txns: [txn({}), txn({ id: 'b', source: 'sub' })] }, no), false);
  assert.equal(usedAutomation({ txns: [], seen: [] }), false);
});
test('the decision is made once and kept', async () => {
  // got Pro, captured payments, Pro ended: that is not "before Pro"
  assert.equal(await start({ txns: [txn({ source: 'notif' })], settings: { autoFree: false } }, () => true), false);
  assert.equal(await start({ txns: [], settings: { autoFree: true } }, no), true);
  await start({ txns: [txn({ source: 'notif' })] }, no);
  assert.equal(JSON.parse(m.get('shiftbook:v1')!).settings.autoFree, true);
  // where Pro is not sold nothing is decided
  assert.equal(await start({ txns: [txn({ source: 'applepay' })] }), undefined);
});

// ---- monthly report ----
const rates: Rate[] = [
  { id: 'r', name: 'Кав’ярня <b>"A&B"</b>', color: '#fff', history: [{ from: '2026-01-01', amount: 150 }, { from: '2026-12-15', amount: 170 }] },
  { id: 'u', name: 'Доставка', color: '#fff', unit: 'шт', history: [{ from: '2026-01-01', amount: 50, unitPrice: 35.5 }] },
];
const at = (mo: number, d: number, h: number, mi = 0) => new Date(2026, mo, d, h, mi).getTime();
const shifts: Shift[] = [
  ...Array.from({ length: 26 }, (_, i) => ({ id: `s${i}`, start: at(11, i + 1, 9), end: at(11, i + 1, 18, (i * 7) % 60), breakMin: i % 3 ? 45 : 0, rateId: 'r', note: 'SECRET-NOTE', extra: i === 4 ? 200 : 0 })),
  { id: 'n', start: at(11, 31, 22), end: at(12, 1, 6), breakMin: 28 / 60, rateId: 'u', note: '', extra: 0, units: 12 },
  { id: 'prev', start: at(10, 30, 9), end: at(10, 30, 17), breakMin: 0, rateId: 'r', note: 'NOVEMBER', extra: 0 },
  { id: 'gone', start: at(11, 27, 9), end: at(11, 27, 10), breakMin: 0, rateId: 'deleted', note: '', extra: 0 },
];
const st = { ...DEFAULT_SETTINGS, otEnabled: true, weekendEnabled: true, rounding: 15 };
test('report: the month only, same total as the app, nothing private, safe text', () => {
  for (const [lang, t] of Object.entries(dicts)) {
    const html = monthReport(shifts, rates, st, t, at(11, 20, 12), at(11, 31, 12));
    if (process.env.REPORT_OUT) writeFileSync(`${process.env.REPORT_OUT}/report-${lang}.html`, html);
    assert.equal(html.match(/<tr>/g)!.length, 1 + 28 + 3); // header, shifts, three rates
    assert.ok(html.includes('01.12.2026 – 31.12.2026'));
    assert.ok(html.includes('30.11') === false);
    assert.ok(!html.includes('SECRET-NOTE') && !html.includes('undefined') && !html.includes('NaN'));
    assert.ok(!html.includes('<b>"A&B"') && html.includes('&#60;b&#62;'));
    assert.ok(html.includes('06:00 +1'));
    const pay = totals(shifts, calcAll(shifts, rates, st), at(11, 1, 0), at(12, 1, 0)).pay;
    assert.ok(html.replace(/\s/g, ' ').includes(Math.floor(pay).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')));
  }
  const plain = monthReport([shifts[1]], rates, DEFAULT_SETTINGS, dicts.uk, at(11, 1, 0));
  assert.ok(!plain.includes(dicts.uk.overtime) && !plain.includes(dicts.uk.repBonus) && !plain.includes(dicts.uk.repByRate));
});
