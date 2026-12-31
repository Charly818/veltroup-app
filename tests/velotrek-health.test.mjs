// Velotrek: health records and the share picture. Run: node --test tests/velotrek-health.test.mjs   (Node 22.18+)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { haversine } from '../velotrek/src/geo.ts';
import { activeKcal, recordedElsewhere, totalKcal } from '../velotrek/src/rideHealth.ts';
import { HIDE_RADIUS, routeLines } from '../velotrek/src/shareRoute.ts';

const MIN = 60000;
const ride = { start: 100 * MIN, end: 160 * MIN };

test('a ride another app recorded is not written again', () => {
  assert.equal(recordedElsewhere(ride, []), false);
  assert.equal(recordedElsewhere(ride, [{ start: 105 * MIN, end: 158 * MIN }]), true);   // watch started later
  assert.equal(recordedElsewhere(ride, [{ start: 90 * MIN, end: 300 * MIN }]), true);    // longer workout around it
  assert.equal(recordedElsewhere(ride, [{ start: 155 * MIN, end: 200 * MIN }]), false);  // next workout, small overlap
  assert.equal(recordedElsewhere(ride, [{ start: 0, end: 90 * MIN }]), false);
});

test('calories: resting energy is not counted twice', () => {
  // 1 h moving inside 1.5 h, 75 kg, 8 MET = 600 kcal
  const r = { id: '1', startedAt: 0, endedAt: 90 * MIN, distance: 20000, movingMs: 60 * MIN, kcal: 600 };
  assert.equal(activeKcal(r, 75), 525);
  assert.equal(totalKcal(r, 75), 525 + 112.5);
  assert.equal(activeKcal({ ...r, kcal: 10 }, 75), 0);
});

// straight north, 10 m apart
const line = (n, from = 0) => Array.from({ length: n }, (_, i) => (
  { lat: 50 + (from + i) * 0.00009, lon: 30, t: i * 1000, alt: null, spd: 5 }));
const box = { x: 100, y: 200, w: 800, h: 600 };
const pts = ls => ls.flatMap(l => l.pts);

test('picture: route fits the box', () => {
  const p = pts(routeLines(line(2000), box, false));
  const ys = p.map(q => q[1]);
  assert.ok(Math.abs(Math.min(...ys) - 200) < 1 && Math.abs(Math.max(...ys) - 800) < 1);
  assert.ok(p.every(q => q[0] >= 100 && q[0] <= 900));
  assert.ok(p.length < 1200);
});

test('picture: nothing near the start and finish, also when the route passes home mid-ride', () => {
  // 3 km out, back home, 3 km out again and back
  const out = line(300), back = [...out].reverse();
  const route = [...out, ...back, ...out, ...back].map((p, i) => ({ ...p, t: i }));
  const all = routeLines(route, box, false), hid = routeLines(route, box, true);
  assert.equal(all.length, 1);
  assert.equal(hid.length, 2); // two separate runs, no line drawn across home
  // the hidden part really is HIDE_RADIUS: the visible route is that much shorter
  const far = haversine(route[0], route[299]);
  const shown = route.filter(p => haversine(route[0], p) >= HIDE_RADIUS);
  assert.ok(Math.abs(haversine(shown[0], out[299]) - (far - HIDE_RADIUS)) < 11);
});

test('picture: a short ride by the house shows no route', () => {
  assert.deepEqual(routeLines(line(30), box, true), []);
});

test('picture: a pause breaks the line', () => {
  const second = line(50, 200); second[0] = { ...second[0], brk: true };
  assert.equal(routeLines([...line(50), ...second], box, false).length, 2);
});
