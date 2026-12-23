// Timing rules of the full-screen video ad. Run: node --test tests/video-ad.test.mjs   (Node 22.18+)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { beforeEach, afterEach, mock, test } from 'node:test';
import { makeVideoAd, VIDEO_AD_GAP_MS as GAP } from '../videoAd.ts';

const MIN = 60_000;
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
let ads, allowed, stored;
const last = () => ads[ads.length - 1];
const make = (unit = true) => makeVideoAd({
  create: () => {
    if (!unit) return null;
    const cbs = {};
    const ad = { shown: 0, loads: 0, addAdEventListener: (t, f) => { cbs[t] = f; return () => { delete cbs[t]; }; }, load() { ad.loads++; }, show: async () => { ad.shown++; cbs.opened?.(); }, emit: (t) => cbs[t]?.() };
    ads.push(ad); return ad;
  },
  allowed: () => allowed, readLast: async () => stored, writeLast: async (v) => { stored = v; },
});
const tick = async (ms) => { mock.timers.tick(ms); await flush(); };
beforeEach(() => { ads = []; allowed = true; stored = null; mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 }); });
afterEach(() => mock.timers.reset());

test('shows at a pause, then not again for 4 minutes', async () => {
  const v = make(); await v.start(); last().emit('loaded');
  await tick(10 * MIN);
  assert.equal(ads[0].shown, 0, 'never by itself');
  v.pause(); await tick(1000); assert.equal(ads[0].shown, 1);
  last().emit('closed'); assert.equal(ads.length, 2, 'next one preloads'); last().emit('loaded');
  await tick(GAP - 5000); v.pause(); await tick(1000); assert.equal(ads[1].shown, 0);
  await tick(5000); v.pause(); await tick(1000); assert.equal(ads[1].shown, 1);
});
test('the 4 minutes survive a restart', async () => {
  stored = String(Date.now() - MIN);
  const v = make(); await v.start(); last().emit('loaded');
  v.pause(); await tick(1000); assert.equal(ads[0].shown, 0);
  await tick(3 * MIN); v.pause(); await tick(1000); assert.equal(ads[0].shown, 1);
});
test('never when not allowed, also if that changes during the short delay', async () => {
  const v = make(); await v.start(); last().emit('loaded');
  allowed = false; v.pause(); await tick(1000); assert.equal(ads[0].shown, 0);
  allowed = true; v.pause(); allowed = false; await tick(1000); assert.equal(ads[0].shown, 0);
  allowed = true; v.pause(); await tick(1000); assert.equal(ads[0].shown, 1);
});
test('a double tap shows one ad', async () => {
  const v = make(); await v.start(); last().emit('loaded');
  v.pause(); v.pause(); await tick(1000); v.pause(); await tick(1000); assert.equal(ads[0].shown, 1);
});
test('not loaded: skipped, and a late load does not pop up later', async () => {
  const v = make(); await v.start(); v.pause(); last().emit('loaded'); await tick(5000); assert.equal(ads[0].shown, 0);
});
test('a failed load is retried after a minute', async () => {
  const v = make(); await v.start(); last().emit('error'); await tick(30_000); assert.equal(ads.length, 1);
  await tick(31_000); assert.equal(ads.length, 2); assert.equal(last().loads, 1);
});
test('an ad older than 55 minutes is replaced, not shown', async () => {
  const v = make(); await v.start(); last().emit('loaded'); await tick(56 * MIN);
  v.pause(); await tick(1000); assert.equal(ads[0].shown, 0); assert.equal(ads.length, 2);
  last().emit('loaded'); v.pause(); await tick(1000); assert.equal(ads[1].shown, 1);
});
test('no ad unit in the build: nothing happens', async () => {
  const v = make(false); await v.start(); v.pause(); await tick(1000); assert.equal(ads.length, 0);
});
test('the three apps use the same rules', () => {
  const f = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(f('../shiftbook/src/monetize/videoAd.ts'), f('../videoAd.ts'));
  assert.equal(f('../velotrek/src/videoAd.ts'), f('../videoAd.ts'));
});
