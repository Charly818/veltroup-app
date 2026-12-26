// Monthly report as a printable HTML page (A4). Pure, so it can be tested in Node; exportPdf.ts turns it into a PDF.
import { T } from './i18n';
import { addMonths, calcAll, dayKey, fmtBreak, fmtDur, fmtMoney, hhmm, Rate, Settings, Shift, startOfMonth, totals } from './model';

const esc = (v: string) => v.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const qty = (n: number) => (Math.round(n * 100) / 100).toString().replace('.', ',');
const dmy = (ms: number) => dayKey(ms).split('-').reverse().join('.');

/** Shifts and earnings only: spending and notes are private and the report is meant for an employer. */
export function monthReport(all: Shift[], rates: Rate[], st: Settings, t: T, month: number, now = Date.now()): string {
  const from = startOfMonth(month), to = addMonths(from, 1);
  const calc = calcAll(all, rates, st);
  const tot = totals(all, calc, from, to);
  const list = all.filter(s => s.start >= from && s.start < to).sort((a, b) => a.start - b.start);
  const byId = new Map(rates.map(r => [r.id, r]));
  const rateOf = (s: Shift) => (s.rateId ? byId.get(s.rateId) : undefined);
  const money = (n: number) => fmtMoney(n, st.currency);
  const dur = (h: number) => fmtDur(h, t.hoursShort, t.minShort);
  const extra = list.reduce((a, s) => a + (s.extra || 0), 0);
  const weekend = st.weekendEnabled && list.some(s => [0, 6].includes(new Date(s.start).getDay()));

  type Col = { h: string; cell: (s: Shift) => string; total?: string; left?: boolean; off?: boolean };
  const cols: Col[] = ([
    { h: t.date, left: true, total: t.repTotal, cell: s => { const d = new Date(s.start); return `${dmy(s.start).slice(0, 5)} ${t.weekdays[(d.getDay() + 6) % 7]}`; } },
    { h: t.from, cell: s => hhmm(s.start) },
    { h: t.to, cell: s => hhmm(s.end) + (dayKey(s.end) !== dayKey(s.start) ? ' +1' : '') },
    { h: t.repBreak, cell: s => (s.breakMin > 0 ? fmtBreak(s.breakMin, t.minShort, t.secShort) : '—') },
    { h: t.worked, total: dur(tot.hours), cell: s => dur(calc.get(s.id)!.hours) },
    { h: t.overtime, off: !tot.otHours, total: dur(tot.otHours), cell: s => { const o = calc.get(s.id)!.otHours; return o ? dur(o) : '—'; } },
    { h: t.units, off: !tot.units, total: qty(tot.units), cell: s => (s.units ? `${qty(s.units)} ${rateOf(s)?.unit || t.unitPh}` : '—') },
    { h: t.rate, left: true, cell: s => {
      const c = calc.get(s.id)!, r = rateOf(s);
      const price = [c.perHour ? money(c.perHour) + t.perHour : '', c.unitPrice ? `${money(c.unitPrice)}/${r?.unit || t.unitPh}` : ''].filter(Boolean).join(' + ');
      return `${r?.name ?? t.noRate}${price ? `, ${price}` : ''}`;
    } },
    { h: t.repBonus, off: !extra, total: money(extra), cell: s => (s.extra ? money(s.extra) : '—') },
    { h: t.earned, total: money(tot.pay), cell: s => money(calc.get(s.id)!.pay) },
  ] as Col[]).filter(c => !c.off);

  const groups = new Map<string, { name: string; hours: number; pay: number; n: number }>();
  for (const s of list) {
    const k = rateOf(s)?.id ?? '', c = calc.get(s.id)!;
    const g = groups.get(k) ?? { name: rateOf(s)?.name ?? t.noRate, hours: 0, pay: 0, n: 0 };
    g.hours += c.hours; g.pay += c.pay; g.n++; groups.set(k, g);
  }
  const rules = [
    tot.otHours ? t.repOt.replace('{h}', qty(st.otAfter)).replace('{x}', qty(st.otMult)) : '',
    weekend ? t.repWeekend.replace('{x}', qty(st.weekendMult)) : '',
    st.rounding ? t.repRound.replace('{n}', String(st.rounding)) : '',
  ].filter(Boolean);

  const td = (c: Col, v: string, tag = 'td') => `<${tag}${c.left ? ' class="l"' : ''}>${esc(v)}</${tag}>`;
  const stat = (l: string, v: string, big = '') => `<div class="stat ${big}"><span>${esc(l)}</span><b>${esc(v)}</b></div>`;
  const title = `${t.months[new Date(from).getMonth()]} ${new Date(from).getFullYear()}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5px/1.4 -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #16181D; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1 { font-size: 24px; margin: 0; letter-spacing: -0.3px; }
.sub { color: #6A6F7C; margin: 2px 0 16px; font-size: 11px; }
.stats { display: flex; gap: 22px; padding: 12px 0; border-top: 2px solid #FFB547; border-bottom: 1px solid #E3E5EA; margin-bottom: 14px; }
.stat span { display: block; color: #6A6F7C; }
.stat b { font-size: 14px; white-space: nowrap; }
.stat.big { margin-left: auto; text-align: right; }
.stat.big b { font-size: 19px; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; break-inside: avoid; }
th { color: #6A6F7C; font-weight: 600; border-bottom: 1px solid #16181D; }
th, td { text-align: right; padding: 4px 5px; vertical-align: top; }
td { border-bottom: 1px solid #ECEEF2; white-space: nowrap; }
.l { text-align: left; }
td.l { white-space: normal; }
td:first-child { white-space: nowrap; }
th:first-child, td:first-child { padding-left: 0; }
th:last-child, td:last-child { padding-right: 0; }
.total td { font-weight: 700; border-bottom: 0; border-top: 1px solid #16181D; }
h2 { font-size: 12px; margin: 20px 0 4px; }
.rates { width: auto; min-width: 55%; }
.rates, .notes { page-break-inside: avoid; break-inside: avoid; }
.notes { color: #6A6F7C; margin-top: 16px; }
</style></head><body>
<h1>${esc(title)}</h1>
<div class="sub">${esc(t.repTitle)} · ${dmy(from)} – ${dmy(new Date(new Date(from).getFullYear(), new Date(from).getMonth() + 1, 0).getTime())}</div>
<div class="stats">${stat(t.shifts, String(tot.count))}${stat(t.worked, dur(tot.hours))}${tot.otHours ? stat(t.overtime, dur(tot.otHours)) : ''}${tot.units ? stat(t.unitsTotal, qty(tot.units)) : ''}${stat(t.earned, money(tot.pay), 'big')}</div>
<table><thead><tr>${cols.map(c => td(c, c.h, 'th')).join('')}</tr></thead><tbody>
${list.map(s => `<tr>${cols.map(c => td(c, c.cell(s))).join('')}</tr>`).join('\n')}
<tr class="total">${cols.map(c => td(c, c.total ?? '')).join('')}</tr>
</tbody></table>
${groups.size > 1 ? `<h2>${esc(t.repByRate)}</h2><table class="rates"><tbody>${[...groups.values()].sort((a, b) => b.pay - a.pay)
    .map(g => `<tr><td class="l">${esc(g.name)}</td><td>${g.n}</td><td>${esc(dur(g.hours))}</td><td>${esc(money(g.pay))}</td></tr>`).join('')}</tbody></table>` : ''}
<div class="notes">${[...rules, `${t.repMade} ${dmy(now)}`].map(x => `<div>${esc(x)}</div>`).join('')}</div>
</body></html>`;
}
