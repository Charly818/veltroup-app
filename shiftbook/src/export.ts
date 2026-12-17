import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { cloudDownload } from './cloud';
import { T } from './i18n';
import { calcAll, dayKey, hhmm, Rate, Settings, Shift } from './model';

export async function exportCsv(list: Shift[], all: Shift[], rates: Rate[], st: Settings, t: T, name: string) {
  const calc = calcAll(all, rates, st);
  const byId = new Map(rates.map(r => [r.id, r]));
  const sep = t.csvHeader.includes(';') ? ';' : ',';
  const dec = (n: number) => (sep === ';' ? n.toFixed(2).replace('.', ',') : n.toFixed(2));
  const q = (v: string) => (/[;,"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const rows = [...list].sort((a, b) => a.start - b.start).map(s => {
    const c = calc.get(s.id)!;
    return [dayKey(s.start), hhmm(s.start), hhmm(s.end), String(s.breakMin), dec(c.hours), dec(c.otHours),
      q(s.rateId ? byId.get(s.rateId)?.name ?? '' : ''), dec(c.perHour), String(c.units).replace('.', sep === ';' ? ',' : '.'), dec(c.unitPrice), dec(s.extra || 0), dec(c.pay), q(s.note)].join(sep);
  });
  const total = list.reduce((a, s) => { const c = calc.get(s.id)!; return { h: a.h + c.hours, p: a.p + c.pay }; }, { h: 0, p: 0 });
  rows.push(['', '', '', '', dec(total.h), '', '', '', '', '', '', dec(total.p), ''].join(sep));
  const csv = '﻿' + [t.csvHeader.split(';').join(sep), ...rows].join('\r\n');
  const file = `shiftbook-${name}.csv`;
  if (Platform.OS === 'web') {
    if (await cloudDownload(file, csv)) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = file; a.click();
    return;
  }
  const f = new File(Paths.cache, file);
  if (f.exists) f.delete();
  f.create();
  f.write(csv);
  await Sharing.shareAsync(f.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: file });
}
