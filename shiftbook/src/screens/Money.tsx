import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { onImported, takeImportCount } from '../autoCapture';
import { AutoSheet, CatIcon, catName, CatsSheet, ImportSheet, daysUntil, SubsSheet, TxnEditor, TxnTarget, whenLabel } from '../components/MoneySheets';
import { Card, ProTag, Segmented, tap } from '../components/ui';
import { exportOpsCsv } from '../export';
import { addMonths, calcAll, dayKey, fmtMoney, hhmm, startOfMonth, totals } from '../model';
import { Category, normMerchant, Txn } from '../money';
import { openPaywall } from '../monetize';
import { useAutomation } from '../pro';
import { updateSettings, useStore, useT } from '../store';
import { curSymbol } from '../fx';
import { C, num } from '../theme';

type View3 = 'cats' | 'merchants' | 'ops';
type Filter = { catId?: string; merchant?: string; auto?: boolean };

export function Money({ top, bottom }: { top: number; bottom: number }) {
  const t = useT();
  const { txns, cats, subs, shifts, rates, settings } = useStore();
  const cur = settings.currency;
  const open = useAutomation();
  const [anchor, setAnchor] = useState(Date.now());
  const [view, setView] = useState<View3>('cats');
  const [filter, setFilter] = useState<Filter>({});
  const [edit, setEdit] = useState<TxnTarget>(null);
  const [sheet, setSheet] = useState<'cats' | 'subs' | 'auto' | 'import' | null>(null);
  const [toast, setToast] = useState<{ n: number; stmt?: boolean } | null>(null);
  useEffect(() => {
    const n = takeImportCount();
    if (n) setToast({ n });
    return onImported(n => setToast({ n }));
  }, []);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 4000); return () => clearTimeout(id); }, [toast]);

  const from = startOfMonth(anchor), to = addMonths(from, 1);
  const isNow = Date.now() >= from && Date.now() < to;
  const catById = useMemo(() => new Map(cats.map(c => [c.id, c])), [cats]);
  const month = useMemo(() => txns.filter(x => x.ts >= from && x.ts < to).sort((a, b) => b.ts - a.ts), [txns, from, to]);
  const calc = useMemo(() => calcAll(shifts, rates, settings), [shifts, rates, settings]);
  const shiftPay = settings.moneyShifts ? totals(shifts, calc, from, to).pay : 0;

  const exp = month.filter(x => x.kind === 'exp');
  const spent = exp.reduce((a, x) => a + x.amount, 0);
  const otherInc = month.filter(x => x.kind === 'inc').reduce((a, x) => a + x.amount, 0);
  const income = shiftPay + otherInc;
  const left = income - spent;
  const review = month.filter(x => x.review);

  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of exp) m.set(x.catId, (m.get(x.catId) ?? 0) + x.amount);
    const withLimits = cats.filter(c => c.kind === 'exp' && c.limit && !m.has(c.id)).map(c => [c.id, 0] as [string, number]);
    return [...m.entries(), ...withLimits].sort((a, b) => b[1] - a[1]);
  }, [exp, cats]);
  const byMerchant = useMemo(() => {
    const m = new Map<string, { name: string; sum: number; n: number; catId: string }>();
    for (const x of exp) {
      const k = normMerchant(x.merchant) || '—';
      const v = m.get(k) ?? { name: x.merchant || '—', sum: 0, n: 0, catId: x.catId };
      v.sum += x.amount; v.n++; m.set(k, v);
    }
    return [...m.values()].sort((a, b) => b.sum - a.sum).slice(0, 20);
  }, [exp]);

  const shown = month.filter(x => (!filter.catId || x.catId === filter.catId)
    && (!filter.merchant || (normMerchant(x.merchant) || '—') === filter.merchant)
    && (!filter.auto || x.source === 'applepay' || x.source === 'notif'));
  const groups = useMemo(() => {
    const g: { key: string; items: Txn[]; sum: number }[] = [];
    for (const x of shown) {
      const k = dayKey(x.ts);
      const sign = x.kind === 'exp' ? -x.amount : x.amount;
      if (g.length && g[g.length - 1].key === k) { g[g.length - 1].items.push(x); g[g.length - 1].sum += sign; } else g.push({ key: k, items: [x], sum: sign });
    }
    return g;
  }, [shown]);

  const upcoming = useMemo(() => subs.filter(s => s.active && daysUntil(s.next) <= 31).sort((a, b) => a.next.localeCompare(b.next)).slice(0, 3), [subs]);
  const hasAuto = txns.some(x => x.source === 'applepay' || x.source === 'notif');

  const daysLeft = isNow ? new Date(to - 1).getDate() - new Date().getDate() + 1 : 0;
  const budget = settings.budget;
  const bLeft = budget - spent;
  const label = `${t.months[new Date(from).getMonth()]} ${new Date(from).getFullYear()}`;
  const step = (n: number) => { tap(); setAnchor(addMonths(from, n)); setFilter({}); };
  const openFiltered = (f: Filter) => { tap(); setFilter(f); setView('ops'); };
  const filterLabel = filter.catId ? catName(catById.get(filter.catId), t) : filter.merchant ? (byMerchant.find(m => (normMerchant(m.name) || '—') === filter.merchant)?.name ?? filter.merchant) : null;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 90, paddingHorizontal: 16, gap: 14 }}>
        <View style={st.head}>
          <Text style={st.h1}>{t.money}</Text>
          <Pressable hitSlop={10} onPress={() => { tap(); exportOpsCsv(month, cats, t, dayKey(from).slice(0, 7)); }} style={st.iconBtn}>
            <Ionicons name="share-outline" size={20} color={C.text} />
          </Pressable>
        </View>

        <View style={st.nav}>
          <Pressable hitSlop={12} onPress={() => step(-1)} style={st.iconBtn}><Ionicons name="chevron-back" size={20} color={C.text} /></Pressable>
          <Pressable onPress={() => { tap(); setAnchor(Date.now()); }}><Text style={st.period}>{label}</Text></Pressable>
          <Pressable hitSlop={12} onPress={() => step(1)} style={st.iconBtn}><Ionicons name="chevron-forward" size={20} color={C.text} /></Pressable>
        </View>

        {toast && (
          <View style={st.toast}><Ionicons name="flash" size={16} color="#111" /><Text style={st.toastT}>{(toast.stmt ? t.stmtDone : t.imported).replace('{n}', String(toast.n))}</Text></View>
        )}

        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Text style={st.sumL}>{t.balanceLeft}</Text>
              <Text style={[st.sumBig, num, { color: left >= 0 ? C.money : C.danger }]} numberOfLines={1} adjustsFontSizeToFit>{fmtMoney(left, cur)}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={st.sumL}>{t.spent}</Text>
              <Text style={[st.sumMid, num]}>{fmtMoney(spent, cur)}</Text>
            </View>
          </View>
          <View style={st.miniRow}>
            <Mini label={settings.moneyShifts ? t.fromShifts : t.income} value={fmtMoney(settings.moneyShifts ? shiftPay : otherInc, cur, true)} color={C.money} />
            {settings.moneyShifts && <Mini label={t.otherIncome} value={fmtMoney(otherInc, cur, true)} />}
            <Mini label={t.ops} value={String(month.length)} />
          </View>
          {budget > 0 && (
            <Pressable onPress={() => { tap(); setSheet('cats'); }} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={st.bL}>{t.budget}</Text>
                <Text style={[st.bL, num]}>{fmtMoney(spent, cur, true)} / {fmtMoney(budget, cur, true)}</Text>
              </View>
              <Progress v={spent / budget} />
              <Text style={[st.bL, num, { color: bLeft >= 0 ? C.text : C.danger }]}>
                {bLeft >= 0 ? `${t.budgetLeft} ${fmtMoney(bLeft, cur, true)}` : `${t.budgetOver} ${fmtMoney(-bLeft, cur, true)}`}
                {bLeft > 0 && daysLeft > 0 ? ` · ${fmtMoney(bLeft / daysLeft, cur, true)} ${t.perDay}` : ''}
              </Text>
            </Pressable>
          )}
        </Card>

        {review.length > 0 && (
          <Pressable onPress={() => { tap(); setEdit({ txn: review[0] }); }} style={st.review}>
            <Ionicons name="help-circle" size={22} color="#111" />
            <View style={{ flex: 1 }}>
              <Text style={st.reviewT}>{t.needCatN.replace('{n}', String(review.length))}</Text>
              <Text style={st.reviewS}>{review[0].merchant || review[0].note || '—'} · {fmtMoney(review[0].amount, cur)} · {t.tapToSort}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#111" />
          </Pressable>
        )}

        <View style={st.quick}>
          <Quick icon="pricetags-outline" label={t.cats} onPress={() => setSheet('cats')} />
          <Quick icon="repeat-outline" label={t.subsShort} onPress={() => setSheet('subs')} />
          <Quick icon="document-text-outline" label={t.stmtShort} onPress={() => (open ? setSheet('import') : openPaywall())} pro={!open} />
          <Quick icon={Platform.OS === 'android' ? 'notifications-outline' : 'logo-apple'} label={t.autoShort} onPress={() => (open ? setSheet('auto') : openPaywall())} dot={open && !hasAuto} pro={!open} />
        </View>

        {upcoming.length > 0 && (
          <Card style={{ padding: 0 }}>
            <Text style={[st.cardH, { padding: 14, paddingBottom: 4 }]}>{t.upcoming}</Text>
            {upcoming.map(s => (
              <Pressable key={s.id} onPress={() => { tap(); setSheet('subs'); }} style={st.line}>
                <CatIcon cat={catById.get(s.catId)} size={30} />
                <Text style={st.lineT} numberOfLines={1}>{s.name}</Text>
                <Text style={st.lineS}>{whenLabel(s.next, t)}</Text>
                <Text style={[st.lineA, num]}>{fmtMoney(s.amount, cur)}</Text>
              </Pressable>
            ))}
          </Card>
        )}

        {!hasAuto && !settings.autoCardHidden && (
          <Pressable onPress={() => { tap(); if (open) setSheet('auto'); else openPaywall(); }}>
            <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <View style={st.autoIcon}><Ionicons name={Platform.OS === 'android' ? 'notifications' : 'logo-apple'} size={22} color="#111" /></View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={st.lineT}>{t.autoTitle}</Text>
                  {!open && <ProTag />}
                </View>
                <Text style={st.lineS2}>{Platform.OS === 'android' ? t.anHint : t.apHint}</Text>
              </View>
              <Pressable hitSlop={12} onPress={() => { tap(); updateSettings({ autoCardHidden: true }); }}>
                <Ionicons name="close" size={20} color={C.muted} />
              </Pressable>
            </Card>
          </Pressable>
        )}

        <Segmented value={view} onChange={v => { setView(v); if (v !== 'ops') setFilter({}); }}
          options={[{ value: 'cats', label: t.byCats }, { value: 'merchants', label: t.byMerchants }, { value: 'ops', label: t.ops }]} />

        {view === 'cats' && (byCat.length ? (
          <Card style={{ padding: 0 }}>
            {byCat.map(([id, sum]) => {
              const c = catById.get(id);
              const lim = c?.limit ?? 0;
              return (
                <Pressable key={id} onPress={() => openFiltered({ catId: id })} style={st.catRow}>
                  <CatIcon cat={c} size={36} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={st.lineT} numberOfLines={1}>{catName(c, t)}</Text>
                      <Text style={[st.lineA, num]}>{fmtMoney(sum, cur)}</Text>
                    </View>
                    {lim ? (
                      <>
                        <Progress v={sum / lim} color={c?.color} />
                        <Text style={st.lineS}>{Math.round((sum / lim) * 100)}% {t.ofLimit} {fmtMoney(lim, cur, true)}</Text>
                      </>
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ flex: 1 }}><Progress v={spent ? sum / spent : 0} color={c?.color} neutral /></View>
                        <Text style={[st.lineS, { width: 38, textAlign: 'right' }]}>{spent ? Math.round((sum / spent) * 100) : 0}%</Text>
                      </View>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </Card>
        ) : <Empty t={t} />)}

        {view === 'merchants' && (byMerchant.length ? (
          <Card style={{ padding: 0 }}>
            <Text style={[st.cardH, { padding: 14, paddingBottom: 4 }]}>{t.topMerchants}</Text>
            {byMerchant.map(m => (
              <Pressable key={m.name} onPress={() => openFiltered({ merchant: normMerchant(m.name) || '—' })} style={st.line}>
                <CatIcon cat={catById.get(m.catId)} size={30} />
                <View style={{ flex: 1 }}>
                  <Text style={st.lineT} numberOfLines={1}>{m.name}</Text>
                  <Text style={st.lineS}>{m.n} {t.count}</Text>
                </View>
                <Text style={[st.lineA, num]}>{fmtMoney(m.sum, cur)}</Text>
              </Pressable>
            ))}
          </Card>
        ) : <Empty t={t} />)}

        {view === 'ops' && (
          <>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {filterLabel ? (
                <Pressable onPress={() => { tap(); setFilter({}); }} style={[st.fchip, st.fchipOn]}>
                  <Text style={st.fchipT}>{filterLabel}</Text><Ionicons name="close-circle" size={16} color={C.text} />
                </Pressable>
              ) : null}
              <Pressable onPress={() => { tap(); setFilter(f => ({ ...f, auto: !f.auto })); }} style={[st.fchip, filter.auto && st.fchipOn]}>
                <Ionicons name={Platform.OS === 'android' ? 'notifications-outline' : 'logo-apple'} size={14} color={C.text} />
                <Text style={st.fchipT}>{Platform.OS === 'android' ? t.fromNotif : t.applePay}</Text>
              </Pressable>
            </View>
            {groups.map(g => {
              const d = new Date(g.key + 'T12:00:00');
              return (
                <View key={g.key} style={{ gap: 8 }}>
                  <View style={st.dayHead}>
                    <Text style={st.dayT}>{t.weekdays[(d.getDay() + 6) % 7]}, {d.getDate()} {t.monthsGen[d.getMonth()]}</Text>
                    <Text style={[st.dayS, num]}>{fmtMoney(g.sum, cur)}</Text>
                  </View>
                  <Card style={{ padding: 0 }}>
                    {g.items.map(x => <TxnRow key={x.id} x={x} cat={catById.get(x.catId)} cur={cur} t={t} onPress={() => setEdit({ txn: x })} />)}
                  </Card>
                </View>
              );
            })}
            {!groups.length && <Empty t={t} />}
          </>
        )}
      </ScrollView>

      <Pressable onPress={() => { tap(); setEdit({ kind: 'exp', day: isNow ? Date.now() : from, catId: filter.catId && catById.get(filter.catId)?.kind === 'exp' ? filter.catId : undefined }); }}
        style={({ pressed }) => [st.fab, { bottom: bottom + 16, transform: [{ scale: pressed ? 0.94 : 1 }] }]}>
        <Ionicons name="add" size={30} color="#111" />
      </Pressable>

      <TxnEditor target={edit} onClose={() => setEdit(null)} />
      <CatsSheet visible={sheet === 'cats'} onClose={() => setSheet(null)} />
      <SubsSheet visible={sheet === 'subs'} onClose={() => setSheet(null)} />
      <AutoSheet visible={sheet === 'auto'} onClose={() => setSheet(null)} />
      <ImportSheet visible={sheet === 'import'} onClose={() => setSheet(null)} onDone={n => { setToast({ n, stmt: true }); setView('ops'); }} />
    </View>
  );
}

function TxnRow({ x, cat, cur, t, onPress }: { x: Txn; cat?: Category; cur: string; t: ReturnType<typeof useT>; onPress: () => void }) {
  const auto = x.source === 'applepay' || x.source === 'notif';
  const bank = auto && !x.merchant ? x.note : ''; // the notification had no shop: show the bank instead
  return (
    <Pressable onPress={() => { tap(); onPress(); }} style={st.line}>
      <CatIcon cat={cat} size={34} />
      <View style={{ flex: 1 }}>
        <Text style={st.lineT} numberOfLines={1}>{x.merchant || bank || catName(cat, t)}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          {auto && <Ionicons name={x.source === 'applepay' ? 'logo-apple' : 'notifications'} size={12} color={C.muted} />}
          {x.source === 'sub' && <Ionicons name="repeat" size={12} color={C.muted} />}
          <Text style={[st.lineS, x.review && { color: C.accent }]} numberOfLines={1}>
            {x.review ? t.needCat : catName(cat, t)} · {hhmm(x.ts)}{x.origCur && x.origAmount ? ` · ${fmtMoney(x.origAmount, curSymbol(x.origCur))}` : ''}{x.note && !bank ? ` · ${x.note}` : ''}
          </Text>
        </View>
      </View>
      <Text style={[st.lineA, num, x.kind === 'inc' && { color: C.money }]}>{x.kind === 'exp' ? '−' : '+'}{fmtMoney(x.amount, cur)}</Text>
    </Pressable>
  );
}

const Progress = ({ v, color, neutral }: { v: number; color?: string; neutral?: boolean }) => {
  const over = !neutral && v > 1;
  const bg = over ? C.danger : !neutral && v > 0.85 ? C.accent : color ?? C.money;
  return (
    <View style={st.track}><View style={[st.fill, { width: `${Math.min(100, Math.max(v > 0 ? 2 : 0, v * 100))}%`, backgroundColor: bg }]} /></View>
  );
};
const Mini = ({ label, value, color }: { label: string; value: string; color?: string }) => (
  <View style={{ flex: 1 }}>
    <Text style={st.miniL}>{label}</Text>
    <Text style={[st.miniV, num, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
  </View>
);
const Quick = ({ icon, label, onPress, dot, pro }: { icon: string; label: string; onPress: () => void; dot?: boolean; pro?: boolean }) => (
  <Pressable onPress={() => { tap(); onPress(); }} style={({ pressed }) => [st.qBtn, { opacity: pressed ? 0.7 : 1 }]}>
    <Ionicons name={icon as any} size={20} color={C.accent} />
    <Text style={st.qT} numberOfLines={1}>{label}</Text>
    {dot && <View style={st.qDot} />}
    {pro && <View style={st.qPro}><ProTag /></View>}
  </Pressable>
);
const Empty = ({ t }: { t: ReturnType<typeof useT> }) => (
  <View style={{ alignItems: 'center', gap: 6, marginTop: 12 }}>
    <Text style={st.emptyT}>{t.noOps}</Text>
    <Text style={st.emptyS}>{t.noOpsHint}</Text>
  </View>
);

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  h1: { color: C.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  period: { color: C.text, fontSize: 18, fontWeight: '700' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'center', backgroundColor: C.money, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8 },
  toastT: { color: '#111', fontWeight: '700' },
  sumL: { color: C.muted, fontSize: 13, fontWeight: '600' },
  sumBig: { fontSize: 30, fontWeight: '800', marginTop: 2 },
  sumMid: { color: C.text, fontSize: 20, fontWeight: '800', marginTop: 2 },
  miniRow: { flexDirection: 'row', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingTop: 12 },
  miniL: { color: C.muted, fontSize: 12 },
  miniV: { color: C.text, fontSize: 15, fontWeight: '700', marginTop: 2 },
  bL: { color: C.muted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  track: { height: 8, borderRadius: 4, backgroundColor: C.card2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  review: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.accent, borderRadius: 16, padding: 14 },
  reviewT: { color: '#111', fontWeight: '800', fontSize: 15 },
  reviewS: { color: '#111', opacity: 0.75, fontSize: 13, marginTop: 1 },
  quick: { flexDirection: 'row', gap: 10 },
  qBtn: { flex: 1, alignItems: 'center', gap: 6, backgroundColor: C.card, borderRadius: 16, paddingVertical: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  qT: { color: C.text, fontSize: 12, fontWeight: '600' },
  qDot: { position: 'absolute', top: 8, right: 12, width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent },
  qPro: { position: 'absolute', top: 5, right: 5 },
  cardH: { color: C.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  autoIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  lineT: { color: C.text, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  lineS: { color: C.muted, fontSize: 13 },
  lineS2: { color: C.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  lineA: { color: C.text, fontSize: 16, fontWeight: '700' },
  fchip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card2, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14, borderWidth: 1.5, borderColor: 'transparent' },
  fchipOn: { borderColor: C.accent },
  fchipT: { color: C.text, fontWeight: '600', fontSize: 13 },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingHorizontal: 4 },
  dayT: { color: C.text, fontSize: 15, fontWeight: '700' },
  dayS: { color: C.muted, fontSize: 14 },
  emptyT: { color: C.text, fontSize: 16, fontWeight: '700' },
  emptyS: { color: C.muted, fontSize: 14, textAlign: 'center' },
  fab: { position: 'absolute', right: 20, width: 60, height: 60, borderRadius: 30, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
});
