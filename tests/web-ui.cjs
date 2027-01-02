// Regression checks for the web UI (html.js / webhtml.android.js) in Chromium.
// Run: node tests/web-ui.cjs   (needs the `playwright` package and a Chromium)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const load = (f, scope = {}) => {
  const src = fs.readFileSync(path.join(root, f), 'utf8').replace(/^import .*$/gm, '').replace(/export default/, 'return');
  return new Function(...Object.keys(scope), src)(...Object.values(scope));
};
const HTML = load('html.js');
const COACH = load('coach.js');
const ios = load('webhtml.js', { HTML, COACH });
const android = load('webhtml.android.js', { HTML, COACH });

const pad = (n) => String(n).padStart(2, '0');
const day = (n = 0) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

let failed = 0;
const ok = (name, cond, extra = '') => { if (!cond) failed++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : ' ' + extra}`); };

(async () => {
  const browser = await chromium.launch();
  // Opens the page the way App.js does: https://localhost origin, ReactNativeWebView bridge, persistent storage.
  async function app(html = ios, { locale = 'uk-UA', store, scheme = 'dark' } = {}) {
    const ctx = await browser.newContext({ locale, colorScheme: scheme, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await ctx.route('https://localhost/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await ctx.addInitScript(() => { window.sent = []; window.ReactNativeWebView = { postMessage: (m) => window.sent.push(m) }; });
    const page = await ctx.newPage();
    page.setDefaultTimeout(3000);
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(String(e)));
    if (store) { await page.goto('https://localhost/'); await page.evaluate((s) => localStorage.setItem('fit1', JSON.stringify(s)), store); }
    await page.goto('https://localhost/');
    return page;
  }
  const apply = (p, d) => p.evaluate((x) => window.healthApply(x), d);
  const type = async (p, sel, v) => { await p.evaluate((q) => { document.querySelector(q).value = ''; }, sel); await p.focus(sel); await p.keyboard.type(v); };
  const go = (p, v) => p.evaluate((x) => COACH.go(x), v); // day | gym | prog
  const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('fit1')));

  let p = await app();
  await p.click('#n2'); await p.check('#recOn'); await p.reload();
  await go(p, 'gym'); 
  ok('gym records block stays on after relaunch', await p.locator('#home .rec').count() === 1);

  p = await app();
  await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  await go(p, 'prog'); await p.fill('#wIn', '80.5');
  await apply(p, { [day()]: { a: 120, r: 910, e: 500 } });
  ok('health refresh keeps a half-typed weight', await p.locator('#wIn').inputValue() === '80.5');
  await p.click('#wBtn');
  await go(p, 'day'); 
  ok('refreshed numbers show after saving', (await p.locator('.rings').innerText()).includes('1030'));

  p = await app();
  await apply(p, { [day()]: { a: 100, r: 900 } });
  await p.evaluate(() => { document.querySelector('#home').firstChild.mark = 1; });
  await apply(p, { [day()]: { a: 100, r: 900 } });
  ok('unchanged health data does not redraw the screen', await p.evaluate(() => document.querySelector('#home').firstChild.mark === 1));

  p = await app();
  await apply(p, { [day()]: { m: 81, e: 1 } });
  await go(p, 'prog'); await p.fill('#wIn', '80.5'); await p.click('#wBtn');
  await apply(p, { [day()]: { m: 81, e: 1 } });
  ok('manual weight is not overwritten by the older health value', (await saved(p)).wt[day()] === 80.5);
  await apply(p, { [day()]: { m: 80.2, e: 1 } });
  ok('a newer health weight still wins', (await saved(p)).wt[day()] === 80.2);

  p = await app();
  await apply(p, { [day()]: { m: 81, e: 1 }, [day(1)]: { m: 82, e: 1 } });
  await go(p, 'prog'); await type(p, '#wIn', '80,5'); await p.click('#wBtn');
  ok('weight accepts a decimal comma', (await saved(p)).wt[day()] === 80.5);
  await p.click('#gTog'); await p.fill('#gIn', '75'); await p.click('#gBtn');
  await p.click('#gTog'); await type(p, '#gIn', '7'); await p.click('#gBtn');
  ok('a mistyped goal does not erase the saved goal', (await saved(p)).goal === 75);
  await p.fill('#gIn', ''); await p.click('#gBtn');
  ok('an empty goal clears it', (await saved(p)).goal === 0);

  p = await app();
  await apply(p, { [day()]: { a: 100, r: 900, e: 700, p: 10 }, [day(1)]: { a: 100, r: 1700, e: 1500 } });
  await apply(p, { [day()]: { a: 100, r: 900 }, [day(1)]: { a: 100, r: 1700, e: 1500 } });
  let s = await saved(p);
  ok('food deleted in Health disappears here too', s.eat[day()] == null && s.mac[day()] == null && s.eat[day(1)] === 1500);
  await apply(p, { [day()]: { a: 100, r: 900 } });
  ok('losing the food permission does not wipe history', (await saved(p)).eat[day(1)] === 1500);
  p = await app(ios, { store: { lang: 'uk', fit: { [day(2)]: 300 }, eat: { [day(2)]: 2000 } } });
  await apply(p, { [day()]: { a: 100, r: 900, e: 10 } });
  ok('restored backup days missing in Health are kept', (await saved(p)).eat[day(2)] === 2000);

  p = await app(ios, { store: { lang: 'uk', proj: 1, fit: {}, rec: { Squat: [{ d: day(), w: 100, r: 5 }] }, plans: [{ n: 'A', x: ['Squat'] }], lay: [{ id: 'rec', on: 1 }] } });
  await p.click('#lgBtn'); await p.click('#lgTabs [data-p=bk]');
  await p.evaluate(() => { navigator.clipboard.writeText = (t) => { window.copied = t; return Promise.resolve(); }; });
  await p.click('#exp');
  const copy = await p.evaluate(() => window.copied);
  p = await app();
  await p.evaluate((t) => { navigator.clipboard.readText = () => Promise.resolve(t); }, copy);
  await p.click('#lgBtn'); await p.click('#lgTabs [data-p=bk]'); await p.click('#imb'); await p.waitForTimeout(50);
  s = await saved(p);
  ok('backup carries gym records, plans and the full-day option', !!s.rec.Squat && s.plans.length === 1 && s.proj === 1);
  await go(p, 'gym'); 
  ok('restored records are visible at once', await p.locator('#home .rec').count() === 1);
  await p.evaluate(() => { window.bad = JSON.stringify({ fit: {}, rec: [], plans: 5, lay: [{ id: 'nope', on: 1 }], preset: 'zzz' }); navigator.clipboard.readText = () => Promise.resolve(window.bad); });
  await p.click('#imb'); await p.waitForTimeout(50); await p.reload();
  ok('a damaged backup does not break the app', p.errors.length === 0 && await p.locator('#home .rings').count() === 1, p.errors.join());

  p = await app(ios, { store: { lang: 'uk', plans: [{ n: 'Old', x: [] }], planSel: 0, lay: [{ id: 'rec', on: 1 }] } });
  await go(p, 'gym'); await p.click('[data-rpe]'); await p.fill('#rpName', 'Нова'); await p.fill('#rpAdd', 'Присід'); await p.click('#rpAddB');
  ok('plan name survives adding an exercise', await p.locator('#rpName').inputValue() === 'Нова');

  for (const [locale, want] of [['en-US', 'en'], ['de-DE', 'de'], ['uk-UA', 'uk'], ['ja-JP', 'en'], ['pt-BR', 'pt']]) {
    p = await app(ios, { locale });
    ok(`first launch language for ${locale}`, await p.evaluate(() => document.documentElement.lang) === want);
  }
  p = await app(ios, { locale: 'en-US', store: { lang: 'uk' } });
  ok('a chosen language is kept', await p.evaluate(() => document.documentElement.lang) === 'uk');

  p = await app(ios, { store: { lang: 'uk', theme: 'light' } });
  ok('page reports its theme to the app', await p.evaluate(() => window.sent.includes('theme:light')));
  p = await app(ios, { store: { lang: 'uk', theme: 'auto' }, scheme: 'dark' });
  await p.emulateMedia({ colorScheme: 'light' }); await p.waitForTimeout(100);
  ok('auto theme follows the system while running', await p.evaluate(() => document.documentElement.dataset.theme) === 'light');

  p = await app(ios, { store: { lang: 'uk', wt: { [day()]: 80 } } });
  await p.click('#n2'); await p.fill('#pAge', '900'); await p.fill('#pH', '180'); await p.click('#pCalc');
  ok('impossible age is rejected', (await p.locator('#bmr').inputValue()) === '1700');

  p = await app();
  await p.click('#n2');
  ok('hardware back leaves settings', await p.evaluate(() => window.hwBack && window.hwBack()) === true && await p.locator('#home').isVisible());
  ok('hardware back on home is not handled', await p.evaluate(() => window.hwBack && window.hwBack()) === false);

  // Android wording
  for (const lang of ['uk', 'en', 'pl', 'de', 'it', 'fr', 'es', 'pt']) {
    p = await app(android, { store: { lang } });
    await apply(p, {});
    const all = await p.evaluate(() => { document.querySelector('#set').hidden = false; return document.body.innerText; });
    const bad = all.match(/[^\n]*(iPhone|Apple|App Store|Фітнес|Fitness\b|Forme\b|Здоров|Zdrowie|Salute|Santé|Salud\b|Saúde|(?<!Samsung )Health(?! Connect))[^\n]*/g);
    ok(`Android text has no Apple wording (${lang})`, !bad, JSON.stringify(bad));
    ok(`Android hides the tip page (${lang})`, !(await p.locator('#toFund').isVisible()));
  }
  p = await app(android);
  await apply(p, { [day()]: { r: 1565 }, [day(1)]: { r: 1565 } });
  ok('setup card shows when only the default resting energy exists', await p.locator('.onb').count() === 1);

  // ---- coach.js: targets, real energy use, protein, warning, manual entry, sample, share card ----
  const last = (n, f) => Object.fromEntries(Array.from({ length: n }, (_, i) => [day(i), f(i)]).filter((x) => x[1] != null));
  p = await app();
  await apply(p, { [day()]: { a: 300, r: 900, e: 0, p: 0 }, [day(1)]: { a: 800, r: 1800, e: 0 }, [day(2)]: { a: 500, r: 1800, e: 2000 } });
  s = await saved(p);
  ok('a day with zero food is not a logged day', await p.evaluate((k) => bal(k), day(1)) === null && s.eat[day(1)] == null);
  await go(p, 'prog'); 
  ok('the week average skips days without food', (await p.locator('.rev .bal').innerText()).includes('300'));
  p = await app(ios, { store: { lang: 'uk', fit: { [day(1)]: 900 }, rest: { [day(1)]: 1800 }, eat: { [day(1)]: 0 } } });
  ok('zeros saved by older versions are dropped', await p.evaluate((k) => bal(k), day(1)) === null);

  // empty phone
  p = await app(); await apply(p, {});
  ok('an empty phone offers entry and sample, no dashes', await p.locator('#stMan').isVisible() && await p.locator('#lE').isVisible() && await p.locator('.rings').count() === 0);
  await go(p, 'gym'); 
  ok('gym records are on for a new install', await p.locator('#home .rec').count() === 1);
  await go(p, 'day'); await p.click('#stSmp');
  ok('sample is labelled', await p.locator('.smp').isVisible() && await p.locator('.rings').count() === 1);
  ok('sample shows the weight and strength warning under its label', await p.locator('#home > .smp + .card.warn').count() === 1);
  await go(p, 'prog'); 
  ok('the warning stays on the Today screen', await p.locator('.card.warn').count() === 0);
  ok('sample shows real energy use', /^\d{4}/.test(await p.locator('.tde .bal').innerText()));
  await go(p, 'gym'); 
  ok('sample shows protein after a record', await p.locator('.rprot').count() === 1);
  await go(p, 'day'); await p.click('#home .plan [data-dt=t]');
  s = await saved(p);
  ok('sample is never saved', !s || (Object.keys(s.eat).length === 0 && Object.keys(s.wt).length === 0));
  await apply(p, {});
  ok('an empty Health refresh keeps the sample open', await p.locator('.smp').count() === 1);
  await p.click('#wX');
  ok('the warning in the sample can be hidden', await p.locator('.card.warn').count() === 0 && !(await saved(p)).wsn);
  await p.click('#smX');
  ok('closing the sample brings back the empty phone', await p.locator('#stMan').isVisible() && await p.locator('.card.warn').count() === 0);
  await p.click('#stSmp'); await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  ok('real data replaces the sample', await p.locator('.smp').count() === 0 && (await saved(p)).eat[day()] === 500);

  // manual entry
  p = await app(); await apply(p, {});
  await p.fill('#lE', '650'); await p.fill('#lP', '40'); await p.click('#lAdd');
  await p.fill('#lE', '350'); await p.fill('#lA', '200'); await p.click('#lAdd');
  ok('typed food adds up', (await p.locator('.rings').innerText()).includes('1000') && await p.locator('.logc .li').count() === 3);
  await apply(p, { [day()]: { a: 100, r: 900, e: 500, p: 30 } });
  ok('typed food is kept next to Health food', await p.evaluate((k) => eatOf(k) === 1500 && macOf(k).p === 70 && fitOf(k) === 100, day()));
  await p.click('.logc [data-lx="0"]');
  ok('a typed entry can be removed', await p.evaluate((k) => eatOf(k), day()) === 850);
  await p.fill('#lE', '12x'); await p.click('#lAdd');
  ok('a wrong number is not added', await p.evaluate((k) => eatOf(k), day()) === 850);

  // real energy use: 2200 kcal a day while losing 0.05 kg a day = 2200 + 385
  const use = (over) => ({ lang: 'en', eat: last(29, (i) => (i ? 2200 : null)), wt: last(29, (i) => (i % 2 ? null : 80 + i * 0.05)), fit: last(29, () => 900), rest: last(29, () => 1900), ...over });
  p = await app(ios, { store: use() });
  let u = await p.evaluate(() => COACH.realUse());
  ok('real energy use from weight and food', Math.abs(u.v - 2585) <= 10 && u.watch === 2800, JSON.stringify(u));
  p = await app(ios, { store: use({ eat: last(6, () => 2200) }) });
  u = await p.evaluate(() => COACH.realUse());
  await go(p, 'prog'); 
  ok('too little food gives no number', u.v === null && u.have[2] === 5 && await p.locator('.tde li').count() === 3, JSON.stringify(u));
  p = await app(ios, { store: use({ wt: last(29, (i) => (i % 7 ? null : 80 + (i % 2 ? 2.5 : -2.5))) }) });
  ok('jumping weight gives no number', await p.evaluate(() => COACH.realUse().noise === 1));

  // training and rest days
  p = await app(ios, { store: use({ preset: 'cut', wk: last(29, (i) => (i && i % 2 ? 1 : 0)) }) });
  let g = await p.evaluate(() => COACH.target());
  ok('training day target is higher and the week average holds', !g.on && g.t - g.r === 300 && Math.abs((g.t + g.r) / 2 - g.avg) <= 10 && Math.abs(g.avg - 2085) <= 10, JSON.stringify(g));
  await apply(p, { [day()]: { a: 100, r: 900, w: 1 } });
  ok('a workout today switches the day', (await p.evaluate(() => COACH.target())).on);
  await p.click('.plan [data-dt=r]');
  ok('the day can be switched by hand', !(await p.evaluate(() => COACH.target())).on);
  await p.click('#plT'); await p.fill('#plB', '1000'); await p.locator('#plB').blur();
  g = await p.evaluate(() => COACH.target());
  ok('the target never goes under the floor', g.r === 1200 && g.t === 1200, JSON.stringify(g));

  // weight and strength
  const fall = (o) => ({ lang: 'en', wt: last(22, (i) => (i % 3 ? null : 78 + i * 0.12)), rec: { Squat: [{ d: day(30), w: 100, r: 5 }, { d: day(3), w: 90, r: 5 }] }, lay: [{ id: 'rec', on: 1 }], ...o });
  p = await app(ios, { store: fall() });
  ok('falling weight and strength give a warning', await p.locator('.card.warn').count() === 1);
  await p.click('#wX'); await p.reload();
  ok('the warning can be hidden', await p.locator('.card.warn').count() === 0);
  p = await app(ios, { store: fall({ rec: { Squat: [{ d: day(30), w: 100, r: 5 }, { d: day(3), w: 102.5, r: 5 }] } }) });
  ok('no warning while strength holds', await p.locator('.card.warn').count() === 0);
  p = await app(ios, { store: fall({ wt: last(22, (i) => (i % 3 ? null : 78)) }) });
  ok('no warning while weight holds', await p.locator('.card.warn').count() === 0);

  // protein after a record
  p = await app(ios, { store: { lang: 'en', preset: 'maint', wt: { [day()]: 80 }, eat: { [day()]: 1200 }, mac: { [day()]: { p: 70 } }, rec: { Squat: [{ d: day(9), w: 100, r: 5 }] }, lay: [{ id: 'rec', on: 1 }] } });
  await go(p, 'gym'); await p.click('#rAddT'); await p.fill('#rW', '105'); await p.fill('#rR', '5'); await p.click('#rSave');
  ok('a record says how much protein is left', (await p.locator('.rprot').innerText()).includes('60 g') && (await p.locator('.rprot').innerText()).includes('70 of 130'));

  // backup and share card
  await p.evaluate(() => { S.me = { '2026-01-02': { f: [{ e: 100, p: 5 }], a: 0 } }; S.dt = { '2026-01-02': 't', x: 5 }; navigator.clipboard.writeText = (t) => { window.copied = t; return Promise.resolve(); }; });
  await p.click('#lgBtn'); await p.click('#lgTabs [data-p=bk]'); await p.click('#exp');
  const copy2 = await p.evaluate(() => window.copied);
  p = await app(); await p.evaluate((t) => { navigator.clipboard.readText = () => Promise.resolve(t); }, copy2);
  await p.click('#lgBtn'); await p.click('#lgTabs [data-p=bk]'); await p.click('#imb'); await p.waitForTimeout(50);
  s = await saved(p);
  ok('backup carries typed food and day types', s.me['2026-01-02'].f[0].e === 100 && s.dt['2026-01-02'] === 't' && !s.dt.x);
  p = await app(ios, { store: use() });
  await go(p, 'prog'); await p.click('#shB'); await p.click('#shG');
  const png = await p.evaluate(() => window.sent.find((m) => m.startsWith('share:')));
  ok('share sends a PNG to the app', !!png && Buffer.from(png.slice(6), 'base64').subarray(1, 4).toString() === 'PNG' && Buffer.from(png.slice(6), 'base64').readUInt32BE(20) === 1920);
  ok('hardware back closes the share card', await p.evaluate(() => window.hwBack()) === true && await p.locator('#sheet').count() === 0);
  // bottom bar
  p = await app(); await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  await p.click('#nP');
  ok('progress tab shows only its blocks', await p.locator('.card.wt').count() === 1 && await p.locator('.rings').count() === 0 && await p.getAttribute('#nP', 'aria-current') === 'true' && await p.getAttribute('#n1', 'aria-current') === 'false');
  await p.click('#n2');
  ok('settings takes the mark from the tab', await p.getAttribute('#nP', 'aria-current') === 'false' && await p.getAttribute('#n2', 'aria-current') === 'true');
  ok('hardware back returns to the same tab, then to today', await p.evaluate(() => [hwBack(), !!document.querySelector('.card.wt'), hwBack(), !!document.querySelector('.rings'), hwBack()].join()) === 'true,true,true,true,false');
  for (const [w, f] of [['food', 'lE'], ['weight', 'wIn'], ['gym', 'rEx']]) {
    await p.click('#nAdd'); await p.click(`[data-add=${w}]`);
    ok(`plus opens ${w} ready to type`, await p.evaluate(() => document.activeElement.id) === f && await p.locator('#addM').count() === 0);
  }
  await p.click('#nAdd'); await p.evaluate(() => hwBack());
  ok('hardware back closes the plus menu', await p.locator('#addM').count() === 0);
  await p.click('#n2'); await p.uncheck('#recOn'); await p.waitForTimeout(20);
  ok('the gym tab goes away with its block', !(await p.locator('#nG').isVisible()));

  const keys = await p.evaluate(() => { const miss = []; Object.keys(I).forEach((l) => Object.keys(I.uk).forEach((k) => { if (/^(st[TPMSH]|sm|pl[A-Z]|w[TWSPX]$|t[KPMLSNW]|c[TEWRDB]$|sh|p[A-Z]|l[EPAOH]|n[DGPSA]$|a[FWR]$)/.test(k) && I[l][k] == null) miss.push(l + '.' + k); })); return miss; });
  ok('new texts exist in every language', keys.length === 0, keys.join());

  // Natural pauses for the full-screen ad (Android only)
  const pauses = (q) => q.evaluate(() => window.sent.filter((m) => m === 'pause').length);
  p = await app(android);
  await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  await go(p, 'prog'); await p.click('#wBtn');
  ok('no pause when the weight field is empty', await pauses(p) === 0);
  await p.fill('#wIn', '80.5');
  ok('no pause while typing', await pauses(p) === 0);
  await p.click('#wBtn');
  await p.waitForTimeout(50);
  ok('saving a weight is a pause', await pauses(p) === 1 && (await saved(p)).wt[day()] === 80.5);
  await p.evaluate((k) => dayCard(k), day());
  await p.evaluate(() => document.querySelector('#dayBack').click());
  ok('closing the day card is a pause', await pauses(p) === 2);
  p = await app();
  await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  await go(p, 'prog'); await p.fill('#wIn', '80.5'); await p.click('#wBtn'); await p.waitForTimeout(50);
  ok('iOS reports no pauses', await pauses(p) === 0);

  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
