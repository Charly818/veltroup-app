import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EditTarget } from '../components/ShiftEditor';
import { ShiftRow } from '../components/ShiftRow';
import { Card, ProTag, Segmented, tap } from '../components/ui';
import { exportCsv } from '../export';
import { exportMonthPdf } from '../exportPdf';
import {
  addDays, addMonths, calcAll, dayKey, fmtDur, fmtMoney, startOfMonth, startOfWeek, totals,
} from '../model';
import { MONETIZED, openPaywall, usePro } from '../monetize';
import { useStore, useT } from '../store';
import { C, num } from '../theme';

type Mode = 'week' | 'month' | 'year';

export function Journal({ top, bottom, onEdit }: { top: number; bottom: number; onEdit: (t: EditTarget) => void }) {
  const t = useT();
  const { shifts, rates, settings } = useStore();
  const cur = settings.currency;
  const [mode, setMode] = useState<Mode>('month');
  const [anchor, setAnchor] = useState(Date.now());
  const [sel, setSel] = useState<string | null>(null);
  const pro = usePro();
  const [making, setMaking] = useState(false);

  const calc = useMemo(() => calcAll(shifts, rates, settings), [shifts, rates, settings]);
  const rateById = useMemo(() => new Map(rates.map(r => [r.id, r])), [rates]);

  const [from, to] = useMemo(() => {
    if (mode === 'week') { const f = startOfWeek(anchor); return [f, addDays(f, 7)]; }
    if (mode === 'month') { const f = startOfMonth(anchor); return [f, addMonths(f, 1)]; }
    const y = new Date(anchor).getFullYear(); return [new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime()];
  }, [mode, anchor]);
  const step = (n: number) => {
    tap(); setSel(null);
    setAnchor(mode === 'week' ? addDays(from, 7 * n) : mode === 'month' ? addMonths(from, n) : new Date(new Date(from).getFullYear() + n, 0, 1).getTime());
  };

  const inPeriod = useMemo(() => shifts.filter(s => s.start >= from && s.start < to).sort((a, b) => b.start - a.start), [shifts, from, to]);
  const tot = totals(shifts, calc, from, to);

  const byDay = useMemo(() => {
    const m = new Map<string, DayV>();
    for (const s of inPeriod) {
      const k = dayKey(s.start); const c = calc.get(s.id)!;
      const v = m.get(k) ?? { hours: 0, pay: 0, units: 0, unit: '' }; v.hours += c.hours; v.pay += c.pay;
      if (s.units) { v.units += s.units; v.unit ||= (s.rateId && rateById.get(s.rateId)?.unit) || t.unitPh; }
      m.set(k, v);
    }
    return m;
  }, [inPeriod, calc, rateById, t]);
  const unitsView = settings.unitsView !== false;

  const label = (() => {
    const f = new Date(from);
    if (mode === 'month') return `${t.months[f.getMonth()]} ${f.getFullYear()}`;
    if (mode === 'year') return String(f.getFullYear());
    const l = new Date(addDays(from, 6));
    return `${f.getDate()} ${t.monthsGen[f.getMonth()]} – ${l.getDate()} ${t.monthsGen[l.getMonth()]}`;
  })();

  const pdf = async () => {
    tap();
    if (!pro) { openPaywall(); return; }
    if (making) return;
    setMaking(true);
    try { await exportMonthPdf(shifts, rates, settings, t, from); } catch { Alert.alert(t.pdfFail, t.tryLater); }
    setMaking(false);
  };

  const visible = sel ? inPeriod.filter(s => dayKey(s.start) === sel) : inPeriod;
  const groups = useMemo(() => {
    const g: { key: string; items: typeof visible }[] = [];
    for (const s of visible) {
      const k = dayKey(s.start);
      if (g.length && g[g.length - 1].key === k) g[g.length - 1].items.push(s); else g.push({ key: k, items: [s] });
    }
    return g;
  }, [visible]);

  const fileName = mode === 'year' ? String(new Date(from).getFullYear()) : dayKey(from).slice(0, mode === 'month' ? 7 : 10);

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 90, paddingHorizontal: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={st.h1}>{t.tabJournal}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {/* where Pro is not sold yet the report stays hidden, so nobody loses it later */}
            {MONETIZED && mode === 'month' && inPeriod.length > 0 && (
              <Pressable hitSlop={6} onPress={pdf} style={[st.pdfBtn, making && { opacity: 0.5 }]} accessibilityLabel={t.proPdf}>
                <Ionicons name="document-text-outline" size={18} color={C.text} />
                <Text style={st.pdfT}>{t.pdf}</Text>
                {!pro && <ProTag />}
              </Pressable>
            )}
            <Pressable hitSlop={6} onPress={() => { tap(); exportCsv(inPeriod, shifts, rates, settings, t, fileName); }} style={st.iconBtn}>
              <Ionicons name="share-outline" size={20} color={C.text} />
            </Pressable>
          </View>
        </View>
        <Segmented value={mode} onChange={m => { setMode(m); setSel(null); }}
          options={[{ value: 'week', label: t.week }, { value: 'month', label: t.month }, { value: 'year', label: t.year }]} />

        <View style={st.nav}>
          <Pressable hitSlop={12} onPress={() => step(-1)} style={st.iconBtn}><Ionicons name="chevron-back" size={20} color={C.text} /></Pressable>
          <Pressable onPress={() => { tap(); setAnchor(Date.now()); setSel(null); }}><Text style={st.period}>{label}</Text></Pressable>
          <Pressable hitSlop={12} onPress={() => step(1)} style={st.iconBtn}><Ionicons name="chevron-forward" size={20} color={C.text} /></Pressable>
        </View>

        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View>
              <Text style={st.sumL}>{t.earned}</Text>
              <Text style={[st.sumBig, num]}>{fmtMoney(tot.pay, cur)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={st.sumL}>{t.worked}</Text>
              <Text style={[st.sumMid, num]}>{fmtDur(tot.hours, t.hoursShort, t.minShort)}</Text>
            </View>
          </View>
          <View style={st.miniRow}>
            <Mini label={t.shifts} value={String(tot.count)} />
            <Mini label={t.overtime} value={fmtDur(tot.otHours, t.hoursShort, t.minShort)} />
            {tot.units > 0 ? <Mini label={t.unitsTotal} value={String(Math.round(tot.units * 100) / 100)} />
              : <Mini label={t.avgPerHour} value={tot.hours ? fmtMoney(tot.pay / tot.hours, cur) : '—'} />}
          </View>
        </Card>

        {mode === 'month' && <MonthGrid from={from} byDay={byDay} sel={sel} onSel={k => setSel(sel === k ? null : k)} t={t} unitsView={unitsView} />}
        {mode === 'week' && <Bars items={Array.from({ length: 7 }, (_, i) => {
          const k = dayKey(addDays(from, i)); return { key: k, label: t.weekdays[i], v: byDay.get(k)?.pay ?? 0, h: byDay.get(k)?.hours ?? 0 };
        })} sel={sel} onSel={k => setSel(sel === k ? null : k)} cur={cur} />}
        {mode === 'year' && <Bars items={Array.from({ length: 12 }, (_, i) => {
          const f = new Date(new Date(from).getFullYear(), i, 1).getTime();
          const tt = totals(shifts, calc, f, addMonths(f, 1));
          return { key: String(i), label: t.months[i].slice(0, 3), v: tt.pay, h: tt.hours };
        })} sel={null} onSel={k => { setMode('month'); setAnchor(new Date(new Date(from).getFullYear(), Number(k), 1).getTime()); }} cur={cur} />}

        {sel && (
          <Pressable onPress={() => setSel(null)} style={st.filter}>
            <Text style={st.filterT}>{`${Number(sel.slice(8))} ${t.monthsGen[Number(sel.slice(5, 7)) - 1]}`}</Text>
            <Ionicons name="close-circle" size={18} color={C.muted} />
          </Pressable>
        )}

        {groups.map(g => {
          const dt = byDay.get(g.key)!;
          const d = new Date(g.key + 'T12:00:00');
          return (
            <View key={g.key} style={{ gap: 8 }}>
              <View style={st.dayHead}>
                <Text style={st.dayT}>{t.weekdays[(d.getDay() + 6) % 7]}, {d.getDate()} {t.monthsGen[d.getMonth()]}</Text>
                <Text style={[st.dayS, num]}>{unitsView && dt.units ? `${fmtQty(dt.units)} ${dt.unit}` : fmtDur(dt.hours, t.hoursShort, t.minShort)} · {fmtMoney(dt.pay, cur)}</Text>
              </View>
              {g.items.map(s => (
                <ShiftRow key={s.id} shift={s} calc={calc.get(s.id)} rate={s.rateId ? rateById.get(s.rateId) : undefined} t={t} cur={cur} onPress={() => onEdit({ shift: s })} />
              ))}
            </View>
          );
        })}
        {!groups.length && <Text style={st.empty}>{t.noShifts}</Text>}
      </ScrollView>
      <Pressable onPress={() => { tap(); onEdit({ day: sel ? new Date(sel + 'T12:00:00').getTime() : (Date.now() >= from && Date.now() < to ? Date.now() : from) }); }}
        style={({ pressed }) => [st.fab, { bottom: bottom + 16, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
        <Ionicons name="add" size={30} color="#111" />
      </Pressable>
    </View>
  );
}

const Mini = ({ label, value }: { label: string; value: string }) => (
  <View style={{ flex: 1 }}>
    <Text style={st.miniL}>{label}</Text>
    <Text style={[st.miniV, num]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
  </View>
);

type DayV = { hours: number; pay: number; units: number; unit: string };
const fmtQty = (n: number) => (Math.round(n * 100) / 100).toString().replace('.', ',');

function MonthGrid({ from, byDay, sel, onSel, t, unitsView }: {
  from: number; byDay: Map<string, DayV>; sel: string | null; onSel: (k: string) => void; t: ReturnType<typeof useT>; unitsView: boolean;
}) {
  const first = new Date(from);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const showU = (v: DayV) => unitsView && v.units > 0;
  const max = Math.max(1, ...[...byDay.values()].filter(v => !showU(v)).map(v => v.hours));
  const maxU = Math.max(1, ...[...byDay.values()].filter(showU).map(v => v.units));
  const today = dayKey(Date.now());
  const cells: (number | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  return (
    <Card style={{ padding: 12 }}>
      <View style={st.gridRow}>{t.weekdays.map(w => <Text key={w} style={st.wd}>{w}</Text>)}</View>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, j) => {
            const i = w * 7 + j;
            if (!d) return <View key={i} style={st.cell} />;
            const k = dayKey(new Date(first.getFullYear(), first.getMonth(), d));
            const v = byDay.get(k);
            const a = v ? 0.25 + 0.75 * (showU(v) ? v.units / maxU : v.hours / max) : 0;
            return (
              <Pressable key={i} style={st.cell} onPress={() => { tap(); onSel(k); }}>
                <View style={[st.cellIn, v && { backgroundColor: `rgba(61,220,151,${a * 0.55})` }, sel === k && { borderColor: C.accent }, k === today && !v && { borderColor: C.dim }]}>
                  <Text style={[st.cellD, v && { color: C.text, fontWeight: '800' }]}>{d}</Text>
                  {v ? <Text style={[st.cellH, num]} numberOfLines={1} adjustsFontSizeToFit>{showU(v) ? `${fmtQty(v.units)}${v.unit.length <= 3 ? ' ' + v.unit : ''}` : (Math.round(v.hours * 10) / 10).toString().replace('.', ',')}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

function Bars({ items, sel, onSel, cur }: { items: { key: string; label: string; v: number; h: number }[]; sel: string | null; onSel: (k: string) => void; cur: string }) {
  const max = Math.max(1, ...items.map(i => i.v));
  const best = items.reduce((b, i) => (i.v > b.v ? i : b), items[0]);
  return (
    <Card style={{ paddingVertical: 14 }}>
      {best.v > 0 && <Text style={[st.barTop, num]}>max {fmtMoney(best.v, cur)}</Text>}
      <View style={st.bars}>
        {items.map(i => (
          <Pressable key={i.key} style={st.barCol} onPress={() => { tap(); onSel(i.key); }}>
            <View style={st.barTrack}>
              <View style={[st.barFill, { height: `${Math.max(i.v ? 4 : 0, (i.v / max) * 100)}%` }, sel === i.key && { backgroundColor: C.accent }]} />
            </View>
            <Text style={[st.barL, sel === i.key && { color: C.accent }]}>{i.label}</Text>
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const st = StyleSheet.create({
  h1: { color: C.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  pdfBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, borderRadius: 19, paddingHorizontal: 14, backgroundColor: C.card2 },
  pdfT: { color: C.text, fontSize: 14, fontWeight: '700' },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  period: { color: C.text, fontSize: 18, fontWeight: '700' },
  sumL: { color: C.muted, fontSize: 13, fontWeight: '600' },
  sumBig: { color: C.money, fontSize: 30, fontWeight: '800', marginTop: 2 },
  sumMid: { color: C.text, fontSize: 20, fontWeight: '800', marginTop: 2 },
  miniRow: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingTop: 12 },
  miniL: { color: C.muted, fontSize: 12 },
  miniV: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 2 },
  gridRow: { flexDirection: 'row' },
  wd: { flex: 1, textAlign: 'center', color: C.muted, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  cell: { flex: 1, aspectRatio: 1, padding: 2 },
  cellIn: { flex: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  cellD: { color: C.muted, fontSize: 14 },
  cellH: { color: C.money, fontSize: 10, fontWeight: '700' },
  bars: { flexDirection: 'row', height: 140, gap: 6, alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', gap: 6, height: '100%' },
  barTrack: { flex: 1, width: '100%', justifyContent: 'flex-end', backgroundColor: C.card2, borderRadius: 8, overflow: 'hidden' },
  barFill: { width: '100%', backgroundColor: C.money, borderRadius: 8 },
  barL: { color: C.muted, fontSize: 11, fontWeight: '600' },
  barTop: { color: C.muted, fontSize: 12, marginBottom: 8, textAlign: 'right' },
  filter: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, backgroundColor: C.card2, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
  filterT: { color: C.text, fontWeight: '600' },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingHorizontal: 4 },
  dayT: { color: C.text, fontSize: 15, fontWeight: '700' },
  dayS: { color: C.muted, fontSize: 14 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 20 },
  fab: { position: 'absolute', right: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
});
