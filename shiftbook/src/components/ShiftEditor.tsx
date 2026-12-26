import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { addDays, calcAll, fmtDur, fmtMoney, hasUnits, parseNum, Shift, uid } from '../model';
import { adPause } from '../monetize';
import { deleteShift, upsertShift, useStore, useT } from '../store';
import { C, num } from '../theme';
import { Btn, confirm, DateTimeField, Field, Sheet, tap } from './ui';

export type EditTarget = { shift?: Shift; day?: number } | null;

export function ShiftEditor({ target, onClose }: { target: EditTarget; onClose: () => void }) {
  const t = useT();
  const { rates, shifts, settings } = useStore();
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [brk, setBrk] = useState('0');
  const [rateId, setRateId] = useState<string | null>(null);
  const [extra, setExtra] = useState('');
  const [units, setUnits] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!target) return;
    const sh = target.shift;
    if (sh) {
      setStart(sh.start); setEnd(sh.end); setBrk(String(sh.breakMin)); setRateId(sh.rateId);
      setExtra(sh.extra ? String(sh.extra) : ''); setNote(sh.note); setUnits(sh.units ? String(sh.units) : '');
    } else {
      const d = new Date(target.day ?? Date.now()); d.setHours(9, 0, 0, 0);
      setStart(d.getTime()); setEnd(d.getTime() + 8 * 3600000); setBrk('0');
      setRateId(shifts[0]?.rateId && rates.some(r => r.id === shifts[0].rateId) ? shifts[0].rateId : rates[0]?.id ?? null);
      setExtra(''); setNote(''); setUnits('');
    }
    setErr('');
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  // end time keeps the start date; if it is earlier than start the shift goes past midnight
  const realEnd = useMemo(() => {
    const e = new Date(start); const ee = new Date(end);
    e.setHours(ee.getHours(), ee.getMinutes(), 0, 0);
    let ms = e.getTime();
    if (ms <= start) ms = addDays(ms, 1);
    return ms;
  }, [start, end]);

  const rate = rates.find(r => r.id === rateId);
  const draft: Shift = {
    id: target?.shift?.id ?? '__draft', start, end: realEnd, breakMin: Math.round(parseNum(brk)),
    rateId, note: note.trim(), extra: parseNum(extra),
    // quantity typed for a piecework rate doesn't stay on the shift after switching to an hourly one
    units: !rate || hasUnits(rate) ? parseNum(units) || undefined : undefined,
  };
  const preview = useMemo(() => {
    const list = [...shifts.filter(x => x.id !== draft.id), draft];
    return calcAll(list, rates, settings).get(draft.id);
  }, [shifts, rates, settings, start, realEnd, brk, rateId, extra, units]); // eslint-disable-line react-hooks/exhaustive-deps

  function setDate(ms: number) {
    const n = new Date(ms); const o = new Date(start);
    n.setHours(o.getHours(), o.getMinutes(), 0, 0);
    const diff = n.getTime() - start;
    setStart(n.getTime()); setEnd(end + diff);
  }

  function save() {
    if (draft.breakMin * 60000 >= realEnd - start) { setErr(t.endBeforeStart); return; }
    upsertShift({ ...draft, id: target?.shift?.id ?? uid() });
    onClose();
    adPause();
  }

  return (
    <Sheet visible={!!target} title={target?.shift ? t.editShift : t.newShift} onClose={onClose} onSave={save}
      saveLabel={t.save} cancelLabel={t.cancel}>
      <View style={{ gap: 8 }}>
        <DateTimeField label={t.date} mode="date" value={start} onChange={setDate} />
        <DateTimeField label={t.from} mode="time" value={start} onChange={setStart} />
        <DateTimeField label={t.to} mode="time" value={realEnd} onChange={setEnd} />
      </View>
      <Field label={t.breakMin} value={brk} onChangeText={setBrk} numeric suffix={t.minShort} />
      {rates.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={st.lbl}>{t.rate}</Text>
          <View style={st.chips}>
            {rates.map(r => (
              <Pressable key={r.id} onPress={() => { tap(); setRateId(r.id); }}
                style={[st.chip, rateId === r.id && { borderColor: r.color, backgroundColor: r.color + '22' }]}>
                <View style={[st.dot, { backgroundColor: r.color }]} />
                <Text style={st.chipText}>{r.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {hasUnits(rate) && (
        <Field label={`${t.units}, ${rate!.unit || t.unitPh}`} value={units} onChangeText={setUnits} numeric placeholder="0" suffix={rate!.unit || t.unitPh} />
      )}
      <Field label={t.extra} value={extra} onChangeText={setExtra} numeric placeholder="0" suffix={settings.currency} />
      <Field label={t.note} value={note} onChangeText={setNote} multiline />
      {preview && (
        <View style={st.preview}>
          <View>
            <Text style={st.pvLabel}>{t.worked}</Text>
            <Text style={[st.pvVal, num]}>{fmtDur(preview.hours, t.hoursShort, t.minShort)}</Text>
            {preview.otHours > 0 && <Text style={st.ot}>{t.overtime}: {fmtDur(preview.otHours, t.hoursShort, t.minShort)}</Text>}
            {preview.units > 0 && <Text style={st.ot}>{preview.units} × {fmtMoney(preview.unitPrice, settings.currency)} = {fmtMoney(preview.unitPay, settings.currency)}</Text>}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={st.pvLabel}>{t.earned}</Text>
            <Text style={[st.pvVal, num, { color: C.money }]}>{fmtMoney(preview.pay, settings.currency)}</Text>
          </View>
        </View>
      )}
      {err ? <Text style={{ color: C.danger, textAlign: 'center' }}>{err}</Text> : null}
      {target?.shift && (
        <Btn kind="danger" icon="trash-outline" title={t.delete}
          onPress={() => confirm(t.deleteShiftQ, t.delete, t.cancel, () => { deleteShift(target.shift!.id); onClose(); })} />
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  lbl: { color: C.muted, fontSize: 13, marginLeft: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: C.card2, borderWidth: 1.5, borderColor: 'transparent' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  chipText: { color: C.text, fontSize: 15, fontWeight: '600' },
  preview: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  pvLabel: { color: C.muted, fontSize: 13 },
  pvVal: { color: C.text, fontSize: 22, fontWeight: '800', marginTop: 4 },
  ot: { color: C.accent, fontSize: 13, marginTop: 4 },
});
