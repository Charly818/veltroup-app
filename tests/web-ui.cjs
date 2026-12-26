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
const ios = load('html.js');
const android = load('webhtml.android.js', { HTML: ios });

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
  const saved = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('fit1')));

  let p = await app();
  await p.click('#n2'); await p.check('#recOn'); await p.reload();
  ok('gym records block stays on after relaunch', await p.locator('#home .rec').count() === 1);

  p = await app();
  await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  await p.fill('#wIn', '80.5');
  await apply(p, { [day()]: { a: 120, r: 910, e: 500 } });
  ok('health refresh keeps a half-typed weight', await p.locator('#wIn').inputValue() === '80.5');
  await p.click('#wBtn');
  ok('refreshed numbers show after saving', (await p.locator('.rings').innerText()).includes('1030'));

  p = await app();
  await apply(p, { [day()]: { a: 100, r: 900 } });
  await p.evaluate(() => { document.querySelector('#home').firstChild.mark = 1; });
  await apply(p, { [day()]: { a: 100, r: 900 } });
  ok('unchanged health data does not redraw the screen', await p.evaluate(() => document.querySelector('#home').firstChild.mark === 1));

  p = await app();
  await apply(p, { [day()]: { m: 81, e: 1 } });
  await p.fill('#wIn', '80.5'); await p.click('#wBtn');
  await apply(p, { [day()]: { m: 81, e: 1 } });
  ok('manual weight is not overwritten by the older health value', (await saved(p)).wt[day()] === 80.5);
  await apply(p, { [day()]: { m: 80.2, e: 1 } });
  ok('a newer health weight still wins', (await saved(p)).wt[day()] === 80.2);

  p = await app();
  await apply(p, { [day()]: { m: 81, e: 1 }, [day(1)]: { m: 82, e: 1 } });
  await type(p, '#wIn', '80,5'); await p.click('#wBtn');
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
  ok('restored records are visible at once', await p.locator('#home .rec').count() === 1);
  await p.evaluate(() => { window.bad = JSON.stringify({ fit: {}, rec: [], plans: 5, lay: [{ id: 'nope', on: 1 }], preset: 'zzz' }); navigator.clipboard.readText = () => Promise.resolve(window.bad); });
  await p.click('#imb'); await p.waitForTimeout(50); await p.reload();
  ok('a damaged backup does not break the app', p.errors.length === 0 && await p.locator('#home .rings').count() === 1, p.errors.join());

  p = await app(ios, { store: { lang: 'uk', plans: [{ n: 'Old', x: [] }], planSel: 0, lay: [{ id: 'rec', on: 1 }] } });
  await p.click('[data-rpe]'); await p.fill('#rpName', 'Нова'); await p.fill('#rpAdd', 'Присід'); await p.click('#rpAddB');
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

  // Natural pauses for the full-screen ad (Android only)
  const pauses = (q) => q.evaluate(() => window.sent.filter((m) => m === 'pause').length);
  p = await app(android);
  await apply(p, { [day()]: { a: 100, r: 900, e: 500 } });
  await p.click('#wBtn');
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
  await p.fill('#wIn', '80.5'); await p.click('#wBtn'); await p.waitForTimeout(50);
  ok('iOS reports no pauses', await pauses(p) === 0);

  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
