import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Calc, fmtBreak, fmtDur, fmtMoney, hhmm, Rate, Shift } from '../model';
import { T } from '../i18n';
import { C, num } from '../theme';
import { useStore } from '../store';
import { tap } from './ui';

export function ShiftRow({ shift, calc, rate, t, cur, onPress, showDate }: {
  shift: Shift; calc?: Calc; rate?: Rate; t: T; cur: string; onPress: () => void; showDate?: boolean;
}) {
  const d = new Date(shift.start);
  const unitsView = useStore().settings.unitsView !== false;
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [st.row, pressed && { opacity: 0.7 }]}>
      <View style={[st.bar, { backgroundColor: rate?.color ?? C.dim }]} />
      {showDate && (
        <View style={st.date}>
          <Text style={st.day}>{d.getDate()}</Text>
          <Text style={st.wd}>{t.weekdays[(d.getDay() + 6) % 7]}</Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[st.time, num]}>{hhmm(shift.start)} – {hhmm(shift.end)}</Text>
        <Text style={st.sub} numberOfLines={1}>
          {rate?.name ?? t.noRate}{shift.units ? ` · ${shift.units} ${rate?.unit || t.unitPh}` : ''}{shift.breakMin ? ` · ${t.breakTotal.toLowerCase()} ${fmtBreak(shift.breakMin, t.minShort, t.secShort)}` : ''}{shift.note ? ` · ${shift.note}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text style={[st.pay, num]}>{fmtMoney(calc?.pay ?? 0, cur)}</Text>
        <Text style={[st.sub, num]}>
          {unitsView && shift.units ? `${(Math.round(shift.units * 100) / 100).toString().replace('.', ',')} ${rate?.unit || t.unitPh}` : fmtDur(calc?.hours ?? 0, t.hoursShort, t.minShort)}{calc && calc.otHours > 0 ? ' ⚡' : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingRight: 14, backgroundColor: C.card, borderRadius: 16, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2, marginLeft: 0 },
  date: { width: 34, alignItems: 'center' },
  day: { color: C.text, fontSize: 20, fontWeight: '800' },
  wd: { color: C.muted, fontSize: 12, fontWeight: '600' },
  time: { color: C.text, fontSize: 16, fontWeight: '700' },
  sub: { color: C.muted, fontSize: 13 },
  pay: { color: C.money, fontSize: 16, fontWeight: '800' },
});
