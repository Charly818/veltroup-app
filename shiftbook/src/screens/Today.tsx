import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EditTarget } from '../components/ShiftEditor';
import { ShiftRow } from '../components/ShiftRow';
import { Btn, Card, Field, FormScroll, Label, Segmented, tap } from '../components/ui';
import {
  addDays, addMonths, calcAll, currentAmount, currentUnitPrice, fmtClock, fmtDur, fmtMoney, hhmm, parseNum, startOfDay, startOfMonth, startOfWeek, totals, uid,
} from '../model';
import { adPause } from '../monetize';
import { setState, upsertRate, useStore, useT } from '../store';
import { C, num, RATE_COLORS } from '../theme';
import { T } from '../i18n';

const CURRENCIES = ['₴', '$', '€', 'zł', '£'];

export function Today({ top, bottom, onEdit }: { top: number; bottom: number; onEdit: (t: EditTarget) => void }) {
  const t = useT();
  const { shifts, rates, settings, active } = useStore();
  const [now, setNow] = useState(Date.now());
  const [pendingRate, setPendingRate] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), active ? 1000 : 30000);
    return () => clearInterval(id);
  }, [active]);

  const calc = useMemo(() => calcAll(shifts, rates, settings), [shifts, rates, settings]);
  const rateById = useMemo(() => new Map(rates.map(r => [r.id, r])), [rates]);
  const d0 = startOfDay(now), w0 = startOfWeek(now), m0 = startOfMonth(now);
  const tDay = totals(shifts, calc, d0, addDays(d0, 1));
  const tWeek = totals(shifts, calc, w0, addDays(w0, 7));
  const tMonth = totals(shifts, calc, m0, addMonths(m0, 1));
  const recent = useMemo(() => [...shifts].sort((a, b) => b.start - a.start).slice(0, 5), [shifts]);

  if (!rates.length) return <Welcome top={top} bottom={bottom} />;

  const cur = settings.currency;
  const d = new Date(now);
  const dateStr = `${d.getDate()} ${t.monthsGen[d.getMonth()]}`;

  // live timer
  let live = null;
  if (active) {
    const breakNow = active.breakStart ? now - active.breakStart : 0;
    const workedMs = now - active.start - active.breakMs - breakNow;
    const rate = active.rateId ? rateById.get(active.rateId) : undefined;
    const pay = (workedMs / 3600000) * (rate ? currentAmount(rate) : 0);
    live = { workedMs, pay, breakMin: Math.round((active.breakMs + breakNow) / 60000), rate, onBreak: !!active.breakStart };
  }
  const lastRateId = shifts.length ? [...shifts].sort((a, b) => b.start - a.start)[0].rateId : null;
  const timerRateId = active?.rateId ?? (lastRateId && rateById.has(lastRateId) ? lastRateId : rates[0].id);
  const pickRate = (id: string) => setState(s => (s.active ? { active: { ...s.active, rateId: id } } : {}));
  const chosenRate = active?.rateId ?? (pendingRate && rateById.has(pendingRate) ? pendingRate : timerRateId);

  function start() {
    setState(() => ({ active: { start: Date.now(), rateId: chosenRate, note: '', breakMs: 0, breakStart: null } }));
  }
  function toggleBreak() {
    setState(s => {
      if (!s.active) return {};
      const a = s.active;
      return a.breakStart
        ? { active: { ...a, breakMs: a.breakMs + (Date.now() - a.breakStart), breakStart: null } }
        : { active: { ...a, breakStart: Date.now() } };
    });
  }
  function finish() {
    setState(s => {
      if (!s.active) return {};
      const a = s.active; const end = Date.now();
      const breakMs = a.breakMs + (a.breakStart ? end - a.breakStart : 0);
      if (end - a.start < 60000) return { active: null };
      const sh = { id: uid(), start: a.start, end, breakMin: Math.round(breakMs / 60000), rateId: a.rateId, note: a.note, extra: 0 };
      return { active: null, shifts: [sh, ...s.shifts] };
    });
    adPause();
  }

  const goalPct = settings.goal > 0 ? Math.min(1, tMonth.pay / settings.goal) : 0;

  return (
    <ScrollView contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 24, paddingHorizontal: 16, gap: 16 }}>
      <View>
        <Text style={st.date}>{dateStr}</Text>
        <Text style={st.h1}>{t.today}</Text>
      </View>

      {!settings.timer && !active ? (
        <Btn icon="add-circle" title={t.quickAdd} onPress={() => onEdit({ day: now })} style={{ height: 64 }} />
      ) : (
      <LinearGradient colors={active ? (live!.onBreak ? ['#2A2410', '#15171D'] : ['#10291F', '#15171D']) : ['#1C1F27', '#15171D']}
        style={st.timer}>
        <View style={st.pillRow}>
          <View style={[st.pill, { backgroundColor: active ? (live!.onBreak ? C.accent + '33' : C.money + '26') : C.card2 }]}>
            <View style={[st.pillDot, { backgroundColor: active ? (live!.onBreak ? C.accent : C.money) : C.dim }]} />
            <Text style={[st.pillText, { color: active ? (live!.onBreak ? C.accent : C.money) : C.muted }]}>
              {active ? (live!.onBreak ? t.onBreak : t.onShift) : t.notWorking}
            </Text>
          </View>
          {active && <Text style={st.since}>{t.startedAt} {hhmm(active.start)}</Text>}
        </View>
        <Text style={[st.clock, num, !active && { color: C.dim }]}>{fmtClock(live?.workedMs ?? 0)}</Text>
        {active ? (
          <View style={st.liveRow}>
            <Text style={[st.liveMoney, num]}>{fmtMoney(live!.pay, cur)}</Text>
            {live!.breakMin > 0 && <Text style={st.liveSub}>{t.breakTotal}: {live!.breakMin} {t.minShort}</Text>}
          </View>
        ) : null}
        {rates.length > 1 && (
          <View style={st.chips}>
            {rates.map(r => {
              const on = r.id === chosenRate;
              return (
                <Pressable key={r.id} onPress={() => { tap(); if (active) pickRate(r.id); else setPendingRate(r.id); }}
                  style={[st.chip, on && { borderColor: r.color, backgroundColor: r.color + '22' }]}>
                  <View style={[st.dot, { backgroundColor: r.color }]} />
                  <Text style={st.chipText}>{r.name} · {currentAmount(r) > 0 || !currentUnitPrice(r) ? fmtMoney(currentAmount(r), cur) : `${fmtMoney(currentUnitPrice(r), cur)}/${r.unit || t.unitPh}`}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {active ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn kind="ghost" icon={live!.onBreak ? 'play' : 'pause'} title={live!.onBreak ? t.resume : t.pause} onPress={toggleBreak} style={{ flex: 1 }} />
            <Btn icon="stop" title={t.finish} color={C.danger} onPress={finish} style={{ flex: 1 }} />
          </View>
        ) : (
          <Btn icon="play" title={t.start} color={C.money} onPress={start} />
        )}
      </LinearGradient>
      )}

      {settings.goal > 0 && (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
            <Text style={st.goalT}>{t.goal}</Text>
            <Text style={[st.goalT, num, { color: C.money }]}>{Math.round(goalPct * 100)}%</Text>
          </View>
          <View style={st.track}><View style={[st.fill, { width: `${goalPct * 100}%` }]} /></View>
          <Text style={[st.goalSub, num]}>{fmtMoney(tMonth.pay, cur)} / {fmtMoney(settings.goal, cur)}</Text>
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Stat label={t.today} hours={tDay.hours} pay={tDay.pay} t={t} cur={cur} />
        <Stat label={t.week} hours={tWeek.hours} pay={tWeek.pay} t={t} cur={cur} />
        <Stat label={t.month} hours={tMonth.hours} pay={tMonth.pay} t={t} cur={cur} />
      </View>

      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Label>{t.recent}</Label>
          <Pressable onPress={() => { tap(); onEdit({ day: now }); }} hitSlop={10} style={st.add}>
            <Ionicons name="add" size={18} color={C.accent} />
            <Text style={st.addText}>{t.addShift}</Text>
          </Pressable>
        </View>
        <View style={{ gap: 8 }}>
          {recent.length ? recent.map(s => (
            <ShiftRow key={s.id} shift={s} calc={calc.get(s.id)} rate={s.rateId ? rateById.get(s.rateId) : undefined} t={t} cur={cur}
              onPress={() => onEdit({ shift: s })} showDate />
          )) : (
            <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
              <Ionicons name="time-outline" size={34} color={C.dim} />
              <Text style={st.emptyT}>{t.noShifts}</Text>
              <Text style={st.emptyS}>{t.noShiftsHint}</Text>
            </Card>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function Stat({ label, hours, pay, t, cur }: { label: string; hours: number; pay: number; t: T; cur: string }) {
  return (
    <View style={st.stat}>
      <Text style={st.statL}>{label}</Text>
      <Text style={[st.statPay, num]} numberOfLines={1} adjustsFontSizeToFit>{fmtMoney(pay, cur, pay >= 1000)}</Text>
      <Text style={[st.statH, num]}>{fmtDur(hours, t.hoursShort, t.minShort)}</Text>
    </View>
  );
}

function Welcome({ top, bottom }: { top: number; bottom: number }) {
  const t = useT();
  const { settings } = useStore();
  const [amount, setAmount] = useState('');
  const [cur, setCur] = useState(settings.currency);
  function go() {
    setState(s => ({ settings: { ...s.settings, currency: cur } }));
    upsertRate({ id: uid(), name: t.defaultRateName, color: RATE_COLORS[0], history: [{ from: '2000-01-01', amount: parseNum(amount) }] });
  }
  return (
    <FormScroll iosInsets contentContainerStyle={{ paddingTop: top + 60, paddingBottom: bottom + 24, paddingHorizontal: 20, gap: 20 }}>
      <View style={st.logo}><Ionicons name="time" size={44} color="#111" /></View>
      <Text style={[st.h1, { textAlign: 'center' }]}>{t.welcomeTitle}</Text>
      <Text style={st.welcomeText}>{t.welcomeText}</Text>
      <Field label={t.rateAmount} value={amount} onChangeText={setAmount} numeric placeholder="150" suffix={`${cur}${t.perHour}`} />
      <View style={{ gap: 6 }}>
        <Text style={{ color: C.muted, fontSize: 13, marginLeft: 4 }}>{t.currency}</Text>
        <Segmented value={cur} onChange={setCur} options={CURRENCIES.map(c => ({ value: c, label: c }))} />
      </View>
      <Btn title={t.getStarted} onPress={go} icon="arrow-forward" />
    </FormScroll>
  );
}
export { CURRENCIES };

const st = StyleSheet.create({
  date: { color: C.muted, fontSize: 15, fontWeight: '600' },
  h1: { color: C.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  timer: { borderRadius: 26, padding: 18, gap: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  pillRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  pillDot: { width: 8, height: 8, borderRadius: 4 },
  pillText: { fontWeight: '700', fontSize: 14 },
  since: { color: C.muted, fontSize: 14 },
  clock: { color: C.text, fontSize: 58, fontWeight: '800', letterSpacing: -1, textAlign: 'center', marginVertical: 4 },
  liveRow: { alignItems: 'center', gap: 2, marginTop: -8 },
  liveMoney: { color: C.money, fontSize: 24, fontWeight: '800' },
  liveSub: { color: C.muted, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: C.card2, borderWidth: 1.5, borderColor: 'transparent' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  chipText: { color: C.text, fontSize: 14, fontWeight: '600' },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 12, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  statL: { color: C.muted, fontSize: 13, fontWeight: '600' },
  statPay: { color: C.money, fontSize: 18, fontWeight: '800' },
  statH: { color: C.text, fontSize: 13 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 8 },
  addText: { color: C.accent, fontWeight: '700', fontSize: 15 },
  emptyT: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 10 },
  emptyS: { color: C.muted, fontSize: 14, marginTop: 4, textAlign: 'center' },
  goalT: { color: C.text, fontWeight: '700', fontSize: 15 },
  track: { height: 10, backgroundColor: C.card2, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, backgroundColor: C.money, borderRadius: 5 },
  goalSub: { color: C.muted, fontSize: 13, marginTop: 8 },
  logo: { width: 88, height: 88, borderRadius: 24, backgroundColor: C.accent, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  welcomeText: { color: C.muted, fontSize: 16, textAlign: 'center', lineHeight: 22 },
});
