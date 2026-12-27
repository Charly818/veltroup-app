// Draws the app icon: a cube, half solid and half scanned mesh. node icon.mjs <out.png>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const C = [512, 520], R = 330;
const iso = (x, y, z) => [C[0] + (x - z) * R * 0.866, C[1] + (x + z) * R * 0.5 - y * R];
const pt = p => p.map(n => n.toFixed(1)).join(',');
const quad = (a, b, c, d) => [a, b, c, d].map(p => pt(iso(...p))).join(' ');
const S = -0.5, E = 0.5, N = 5;
let mesh = '';
const line = (a, b) => { mesh += `M${pt(iso(...a))}L${pt(iso(...b))}`; };
for (let i = 0; i <= N; i++) {
  const t = S + i / N;
  line([t, E, S], [t, E, E]); line([S, E, t], [E, E, t]);
  line([t, S, E], [t, E, E]); line([S, t, E], [E, t, E]);
  line([E, S, t], [E, E, t]); line([E, t, S], [E, t, E]);
}
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  const a = S + i / N, b = S + j / N, d = 1 / N;
  line([a, E, b + d], [a + d, E, b]); line([a, b, E], [a + d, b + d, E]); line([E, b, a + d], [E, b + d, a]);
}
const faces = (top, left, right) => `<polygon points="${quad([S, E, S], [E, E, S], [E, E, E], [S, E, E])}" fill="${top}"/>
<polygon points="${quad([S, S, E], [E, S, E], [E, E, E], [S, E, E])}" fill="${left}"/>
<polygon points="${quad([E, S, S], [E, S, E], [E, E, E], [E, E, S])}" fill="${right}"/>`;
const y = 560;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs>
<clipPath id="up"><rect width="1024" height="${y}"/></clipPath><clipPath id="down"><rect y="${y}" width="1024" height="${1024 - y}"/></clipPath></defs>
<rect width="1024" height="1024" fill="#0E1416"/>
<g clip-path="url(#up)">${faces('#8FF5DC', '#2FBFA2', '#5CE6C7')}</g>
<g clip-path="url(#down)">${faces('#13211F', '#13211F', '#172A27')}<path d="${mesh}" stroke="#5CE6C7" stroke-width="6" stroke-linecap="round" fill="none"/></g>
<rect x="112" y="${y - 7}" width="800" height="14" rx="7" fill="#fff"/></svg>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
await page.screenshot({ path: process.argv[2] });
await browser.close();
