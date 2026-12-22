import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Btn, Card, confirm, DateTimeField, Field, Label, Sheet, tap } from '../components/ui';
import { currentAmount, currentUnitPrice, dayKey, fmtMoney, parseNum, Rate, uid } from '../model';
import { deleteRate, upsertRate, useStore, useT } from '../store';
import { C, num, RATE_COLORS } from '../theme';

export function Rates({ top, bottom }: { top: number; bottom: number }) {
  const t = useT();
  const { rates, shifts, settings } = useStore();
  const [edit, setEdit] = useState<Rate | 'new' | null>(null);
  const cur = settings.currency;
  const used = (id: string) => shifts.filter(s => s.rateId === id).length;
  return (
    <ScrollView contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 24, paddingHorizontal: 16, gap: 14 }}>
      <Text style={st.h1}>{t.rates}</Text>
      <Text style={st.hint}>{t.rateHint}</Text>
      {rates.map(r => {
        const hist = [...r.history].sort((a, b) => b.from.localeCompare(a.from));
        const now = hist.find(h => h.from <= dayKey(Date.now())) ?? hist[hist.length - 1];
        return (
          <Pressable key={r.id} onPress={() => { tap(); setEdit(r); }}>
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={[st.sw, { backgroundColor: r.color }]} />
                <View style={{ flex: 1 }}>
                  <Text style={st.name}>{r.name}</Text>
                  <Text style={st.sub}>{t.shifts}: {used(r.id)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  {(currentAmount(r) > 0 || !currentUnitPrice(r)) && <Text style={[st.amt, num]}>{fmtMoney(currentAmount(r), cur)}<Text style={st.ph}>{t.perHour}</Text></Text>}
                  {currentUnitPrice(r) > 0 && <Text style={[st.amt, num, currentAmount(r) > 0 && { fontSize: 15 }]}>{fmtMoney(currentUnitPrice(r), cur)}<Text style={st.ph}>/{r.unit || t.unitPh}</Text></Text>}
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.dim} />
              </View>
              {hist.length > 1 && (
                <View style={st.histBox}>
                  {hist.slice(0, 3).map((h, i) => (
                    <Text key={h.from + i} style={[st.histT, num]}>
                      {h === now ? '● ' : '○ '}{fmtMoney(h.amount, cur)}{t.perHour}{h.unitPrice ? ` · ${fmtMoney(h.unitPrice, cur)}/${r.unit || t.unitPh}` : ''}{h.from > '2000-01-01' ? ` ${t.since} ${fmtDate(h.from)}` : ''}
                    </Text>
                  ))}
                </View>
              )}
            </Card>
          </Pressable>
        );
      })}
      <Btn kind="ghost" icon="add" title={t.addRate} onPress={() => setEdit('new')} />
      <RateEditor target={edit} onClose={() => setEdit(null)} />
    </ScrollView>
  );
}

export const fmtDate = (k: string) => (k <= '2000-01-01' ? '—' : `${k.slice(8)}.${k.slice(5, 7)}.${k.slice(0, 4)}`);

/** index (in date order) of the step in force today */
const currentIdx = (sorted: Rate['history']) => {
  const today = dayKey(Date.now());
  let idx = 0; sorted.forEach((h, i) => { if (h.from <= today) idx = i; });
  return idx;
};

function RateEditor({ target, onClose }: { target: Rate | 'new' | null; onClose: () => void }) {
  const t = useT();
  const { rates, settings } = useStore();
  const isNew = target === 'new';
  const [name, setName] = useState('');
  const [color, setColor] = useState(RATE_COLORS[0]);
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState('');
  const [uPrice, setUPrice] = useState('');
  const [newUnitP, setNewUnitP] = useState('');
  const [hist, setHist] = useState<Rate['history']>([]);
  const [newAmt, setNewAmt] = useState('');
  const [newFrom, setNewFrom] = useState(Date.now());
  const cur = settings.currency;

  useEffect(() => {
    if (!target) return;
    if (target === 'new') {
      setName(''); setColor(RATE_COLORS[rates.length % RATE_COLORS.length]); setAmount(''); setHist([]); setUnit(''); setUPrice('');
    } else {
      setName(target.name); setColor(target.color); setHist(target.history); setAmount(String(currentAmount(target)));
      setUnit(target.unit ?? ''); setUPrice(currentUnitPrice(target) ? String(currentUnitPrice(target)) : '');
    }
    setNewAmt(''); setNewUnitP(''); setNewFrom(Date.now());
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  /** history with the edited top fields written into the step that is in force today (a correction, not a change over time) */
  function corrected(h0: Rate['history']) {
    const sorted = [...h0].sort((a, b) => a.from.localeCompare(b.from));
    const idx = currentIdx(sorted);
    if (sorted[idx]) sorted[idx] = { ...sorted[idx], amount: parseNum(amount), unitPrice: parseNum(uPrice) };
    return sorted;
  }
  function withChange(h0: Rate['history']) {
    const k = dayKey(newFrom);
    const step = { from: k, amount: newAmt.trim() ? parseNum(newAmt) : parseNum(amount), unitPrice: newUnitP.trim() ? parseNum(newUnitP) : parseNum(uPrice) };
    return [...corrected(h0).filter(x => x.from !== k), step].sort((a, b) => a.from.localeCompare(b.from));
  }
  /** shows the history and puts the amount in force today into the top fields */
  function showHist(h: Rate['history']) {
    const c = h[currentIdx(h)];
    setHist(h); setAmount(String(c?.amount ?? 0)); setUPrice(c?.unitPrice ? String(c.unitPrice) : '');
  }

  function save() {
    if (!target) return;
    const nm = name.trim() || t.defaultRateName;
    if (target === 'new') {
      upsertRate({ id: uid(), name: nm, color, unit: unit.trim() || undefined, history: [{ from: '2000-01-01', amount: parseNum(amount), unitPrice: parseNum(uPrice) }] });
    } else {
      // a new amount typed but not yet applied counts too
      const history = newAmt.trim() || newUnitP.trim() ? withChange(hist) : corrected(hist);
      upsertRate({ ...target, name: nm, color, unit: unit.trim() || undefined, history });
    }
    onClose();
  }

  function applyChange() {
    showHist(withChange(hist)); setNewAmt(''); setNewUnitP('');
  }

  const sortedDesc = [...hist].sort((a, b) => b.from.localeCompare(a.from));

  return (
    <Sheet visible={!!target} title={isNew ? t.newRate : t.editRate} onClose={onClose} onSave={save} saveLabel={t.save} cancelLabel={t.cancel}>
      <Field label={t.rateName} value={name} onChangeText={setName} placeholder={t.defaultRateName} />
      <Field label={t.rateAmount} value={amount} onChangeText={setAmount} numeric placeholder="0" suffix={`${cur}${t.perHour}`} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label={t.unitName} value={unit} onChangeText={setUnit} placeholder={t.unitPh} /></View>
        <View style={{ flex: 1.4 }}><Field label={t.unitPrice} value={uPrice} onChangeText={setUPrice} numeric placeholder="0" suffix={`${cur}/${unit.trim() || t.unitPh}`} /></View>
      </View>
      <Text style={st.hintSmall}>{t.unitHint}</Text>
      <View style={{ gap: 6 }}>
        <Text style={st.lbl}>{t.color}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {RATE_COLORS.map(c => (
            <Pressable key={c} onPress={() => { tap(); setColor(c); }} style={[st.colorDot, { backgroundColor: c }, color === c && st.colorOn]} />
          ))}
        </View>
      </View>
      {!isNew && (
        <>
          <Card style={{ gap: 10, marginTop: 6 }}>
            <Text style={st.secT}>{t.changeRate}</Text>
            <Field label={t.newAmount} value={newAmt} onChangeText={setNewAmt} numeric placeholder={amount || '0'} suffix={`${cur}${t.perHour}`} />
            <Field label={t.newUnitPrice} value={newUnitP} onChangeText={setNewUnitP} numeric placeholder={uPrice || '0'} suffix={`${cur}/${unit.trim() || t.unitPh}`} />
            <DateTimeField label={t.effectiveFrom} mode="date" value={newFrom} onChange={setNewFrom} />
            <Btn small title={t.apply} icon="checkmark" onPress={applyChange} />
          </Card>
          <View>
            <Label>{t.history}</Label>
            <Card style={{ padding: 0 }}>
              {sortedDesc.map((h, i) => (
                <View key={h.from} style={[st.histRow, i > 0 && st.histSep]}>
                  <Text style={[st.histAmt, num]}>{fmtMoney(h.amount, cur)}{t.perHour}{h.unitPrice ? ` · ${fmtMoney(h.unitPrice, cur)}/${unit.trim() || t.unitPh}` : ''}</Text>
                  <Text style={[st.histDate, num]}>{h.from <= '2000-01-01' ? '' : `${t.since} ${fmtDate(h.from)}`}</Text>
                  {sortedDesc.length > 1 && (
                    <Pressable hitSlop={10} onPress={() => showHist(corrected(hist).filter(x => x.from !== h.from))}>
                      <Ionicons name="close-circle" size={20} color={C.dim} />
                    </Pressable>
                  )}
                </View>
              ))}
            </Card>
          </View>
          {rates.length > 1 && (
            <Btn kind="danger" icon="trash-outline" title={t.delete}
              onPress={() => confirm(t.deleteRateQ, t.delete, t.cancel, () => { deleteRate((target as Rate).id); onClose(); })} />
          )}
        </>
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  h1: { color: C.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  hint: { color: C.muted, fontSize: 14, lineHeight: 20, marginTop: -6 },
  sw: { width: 14, height: 40, borderRadius: 7 },
  name: { color: C.text, fontSize: 17, fontWeight: '700' },
  sub: { color: C.muted, fontSize: 13, marginTop: 2 },
  amt: { color: C.money, fontSize: 19, fontWeight: '800' },
  ph: { color: C.muted, fontSize: 13, fontWeight: '600' },
  histBox: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingTop: 8, gap: 3, marginLeft: 26 },
  histT: { color: C.muted, fontSize: 13 },
  lbl: { color: C.muted, fontSize: 13, marginLeft: 4 },
  hintSmall: { color: C.muted, fontSize: 13, marginTop: -6, marginLeft: 4, lineHeight: 18 },
  colorDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: 'transparent' },
  colorOn: { borderColor: C.text },
  secT: { color: C.text, fontSize: 16, fontWeight: '700' },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  histSep: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  histAmt: { color: C.text, fontSize: 16, fontWeight: '700', flex: 1 },
  histDate: { color: C.muted, fontSize: 14 },
});
