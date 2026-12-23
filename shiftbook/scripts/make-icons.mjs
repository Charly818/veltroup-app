// Draws the icon set in assets/ from one vector source: node scripts/make-icons.mjs (needs playwright).
// The dial is exactly in the middle of the canvas; the coin hangs on its rim, so centre the dial, never the pair.
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const ART = `
  <defs>
    <linearGradient id="amber" x1="-332" y1="-332" x2="332" y2="332" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#FFCA74"/><stop offset="1" stop-color="#FF9E18"/></linearGradient>
    <linearGradient id="green" x1="0" y1="-136" x2="0" y2="136" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5AEFAF"/><stop offset="1" stop-color="#24BA7A"/></linearGradient>
    <mask id="gap" maskUnits="userSpaceOnUse" x="-600" y="-600" width="1200" height="1200"><rect x="-600" y="-600" width="1200" height="1200" fill="#fff"/><circle cx="219" cy="219" r="164" fill="#000"/></mask>
  </defs>
  <g mask="url(#gap)">
    <circle r="300" fill="none" stroke="url(#amber)" stroke-width="64"/>
    <path d="M0-226V-194M0 226V194M-226 0H-194M226 0H194" stroke="#966E35" stroke-width="20" stroke-linecap="round"/>
    <path d="M0 0V-150M0 0L86 65" stroke="#F4F5F7" stroke-width="50" stroke-linecap="round"/>
    <circle r="30" fill="#F4F5F7"/>
  </g>
  <g transform="translate(219 219)"><circle r="136" fill="url(#green)"/><path d="M0-46V46M-46 0H46" stroke="#0B0C10" stroke-width="24" stroke-linecap="round"/></g>`;
const BG = '<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1D2029"/><stop offset="1" stop-color="#0B0C10"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#bg)"/>';
const svg = (scale, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">${bg ? BG : ''}<g transform="translate(512 512) scale(${scale})">${ART}</g></svg>`;

const files = [
  ['icon.png', 1024, 1, true], // iOS and the old square Android icon
  ['android-icon.png', 1024, 0.685, false], // adaptive foreground: everything inside the 66dp safe circle
  ['splash-icon.png', 1024, 1, false],
  ['favicon.png', 48, 1, true],
];
const browser = await chromium.launch();
for (const [name, size, scale, bg] of files) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg(scale, bg)}`);
  fs.writeFileSync(new URL(`../assets/${name}`, import.meta.url), await page.screenshot({ omitBackground: !bg }));
  await page.close();
}
await browser.close();
