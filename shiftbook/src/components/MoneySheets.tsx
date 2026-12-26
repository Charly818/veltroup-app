import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File as FSFile } from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { BankNotifs } from '../autoCapture';
import { convert, curSymbol, homeCode } from '../fx';
import { T } from '../i18n';
import { adPause } from '../monetize';
import { dayKey, fmtMoney, fromKey, parseNum, uid } from '../model';
import {
  CAT_COLORS, CAT_ICONS, Category, detectSubs, guessCategory, monthlyCost, nextDate, normMerchant, OTHER_EXP, OTHER_INC, Sub, SubPeriod, Txn, TxnKind,
} from '../money';
import { NumInput } from '../screens/Settings';
import { convertRows, markDups, parseStatement, rowsToTxns, StmtRow } from '../statement';
import {
  addTxns, deleteCat, deleteSub, deleteTxn, learnRule, postSubs, updateSettings, upsertCat, upsertSub, upsertTxn, useStore, useT,
} from '../store';
import { C, num } from '../theme';
import { Btn, Card, confirm, DateTimeField, Field, Label, Row, Segmented, Sep, Sheet, tap } from './ui';

export const catName = (c: Category | undefined, t: T) => (c ? c.name || t.cat[c.key ?? ''] || '—' : '—');

export function CatIcon({ cat, size = 36 }: { cat?: Category; size?: number }) {
  const color = cat?.color ?? C.muted;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color + '26', alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={(cat?.icon ?? 'ellipsis-horizontal') as any} size={size * 0.5} color={color} />
    </View>
  );
}

function CatChips({ cats, kind, value, onChange, t }: { cats: Category[]; kind: TxnKind; value: string; onChange: (id: string) => void; t: T }) {
  return (
    <View style={st.chips}>
      {cats.filter(c => c.kind === kind).map(c => {
        const on = c.id === value;
        return (
          <Pressable key={c.id} onPress={() => { tap(); onChange(c.id); }}
            style={[st.chip, on && { borderColor: c.color, backgroundColor: c.color + '22' }]}>
            <Ionicons name={c.icon as any} size={16} color={c.color} />
            <Text style={st.chipText}>{catName(c, t)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------- transaction editor ----------------
export type TxnTarget = { txn?: Txn; kind?: TxnKind; day?: number; catId?: string } | null;

export function TxnEditor({ target, onClose }: { target: TxnTarget; onClose: () => void }) {
  const t = useT();
  const { cats, rules, settings } = useStore();
  const [kind, setKind] = useState<TxnKind>('exp');
  const [amount, setAmount] = useState('');
  const [catId, setCatId] = useState(OTHER_EXP);
  const [picked, setPicked] = useState(false);
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [ts, setTs] = useState(Date.now());
  const [remember, setRemember] = useState(true);
  const [err, setErr] = useState('');
  const home = homeCode(settings.currency);
  const [cur, setCur] = useState(home);
  const [conv, setConv] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    if (!target) return;
    const x = target.txn;
    if (x) {
      const foreign = !!x.origCur && !!x.origAmount;
      setKind(x.kind); setAmount(String(foreign ? x.origAmount : x.amount).replace('.', ',')); setCatId(x.catId); setMerchant(x.merchant); setNote(x.note); setTs(x.ts);
      setCur(foreign ? x.origCur! : home);
      setPicked(!x.review);
    } else {
      setCur(home);
      const k = target.kind ?? 'exp';
      setKind(k); setAmount(''); setCatId(target.catId ?? (k === 'exp' ? OTHER_EXP : OTHER_INC)); setMerchant(''); setNote('');
      const now = new Date(); const d = new Date(target.day ?? Date.now()); d.setHours(now.getHours(), now.getMinutes(), 0, 0); setTs(d.getTime());
      setPicked(!!target.catId);
    }
    setRemember(true); setErr('');
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  // guess the category from the merchant until the user picks one
  useEffect(() => {
    if (picked || kind !== 'exp') return;
    setCatId(guessCategory(merchant, rules, cats) ?? OTHER_EXP);
  }, [merchant, picked, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const x = target?.txn;
  const kept = (a: number) => !!x && !!x.origCur && x.origCur === cur && x.origAmount === a && x.amount !== a && dayKey(x.ts) === dayKey(ts);
  // foreign currency: preview the amount in the app currency at the NBU rate of the operation's day
  useEffect(() => {
    const a = parseNum(amount);
    if (cur === home || !(a > 0)) { setConv(undefined); return; }
    // sum, currency and day unchanged: keep the recorded amount (it may be the bank's own rate) and don't need internet
    if (kept(a)) { setConv(x!.amount); return; }
    let live = true;
    setConv(undefined);
    const id = setTimeout(() => { convert(a, cur, home, ts).then(v => { if (live) setConv(v); }); }, 300);
    return () => { live = false; clearTimeout(id); };
  }, [amount, cur, home, ts, target]); // eslint-disable-line react-hooks/exhaustive-deps

  const ruleExists = rules.some(r => r.match === normMerchant(merchant) && r.catId === catId);
  const showRemember = kind === 'exp' && !!merchant.trim() && !ruleExists && (picked || !!x?.review);

  function switchKind(k: TxnKind) {
    setKind(k);
    const c = cats.find(c => c.id === catId);
    if (!c || c.kind !== k) { setCatId(k === 'exp' ? OTHER_EXP : OTHER_INC); setPicked(false); }
  }
  function save() {
    const a = parseNum(amount);
    if (!(a > 0)) { setErr(t.amount); return; }
    const foreign = cur !== home;
    if (foreign && conv == null) { setErr(conv === null ? t.fxOffline : t.fxWait); return; }
    upsertTxn({
      id: x?.id ?? uid(), ts, amount: foreign ? conv! : Math.round(a * 100) / 100, kind, catId, merchant: merchant.trim(), note: note.trim(),
      source: x?.source ?? 'manual', card: x?.card, subId: x?.subId, review: false,
      ...(foreign ? { origAmount: Math.round(a * 100) / 100, origCur: cur } : {}),
    });
    if (showRemember && remember) learnRule(merchant, catId);
    onClose();
    adPause();
  }

  const title = x ? t.editOp : kind === 'exp' ? t.newExpense : t.newIncome;
  return (
    <Sheet visible={!!target} title={title} onClose={onClose} onSave={save} saveLabel={t.save} cancelLabel={t.cancel}>
      <Segmented value={kind} onChange={switchKind} options={[{ value: 'exp', label: t.expense }, { value: 'inc', label: t.income }]} />
      <View style={st.amountWrap}>
        <Text style={[st.amountSign, { color: kind === 'exp' ? C.danger : C.money }]}>{kind === 'exp' ? '−' : '+'}</Text>
        <Field label="" value={amount} onChangeText={setAmount} numeric placeholder="0" suffix={curSymbol(cur)} />
      </View>
      <View style={st.chips}>
        {[home, ...['UAH', 'USD', 'EUR', 'PLN', 'GBP'].filter(c => c !== home)].map(c => (
          <Pressable key={c} onPress={() => { tap(); setCur(c); setErr(''); }} style={[st.chip, cur === c && { borderColor: C.accent, backgroundColor: C.accent + '22' }]}>
            <Text style={st.chipText}>{curSymbol(c)} {c}</Text>
          </Pressable>
        ))}
      </View>
      {cur !== home && (
        <Text style={st.srcT}>{conv ? `≈ ${fmtMoney(conv, settings.currency)} · ${t.fxRate}` : conv === null ? t.fxOffline : t.fxWait}</Text>
      )}
      {x?.source && x.source !== 'manual' && (
        <View style={st.srcBadge}>
          <Ionicons name={x.source === 'applepay' ? 'logo-apple' : x.source === 'sub' ? 'repeat' : 'notifications'} size={14} color={C.muted} />
          <Text style={st.srcT}>{x.source === 'applepay' ? t.applePay : x.source === 'sub' ? t.fromSub : t.fromNotif}{x.card ? ` · ${x.card}` : ''}</Text>
        </View>
      )}
      <Field label={t.merchant} value={merchant} onChangeText={setMerchant} placeholder={kind === 'exp' ? t.merchantPh : ''} />
      <View style={{ gap: 6 }}>
        <Text style={st.lbl}>{x?.review && !picked ? t.needCat : t.category}</Text>
        <CatChips cats={cats} kind={kind} value={catId} onChange={id => { setCatId(id); setPicked(true); }} t={t} />
      </View>
      {showRemember && (
        <Pressable onPress={() => { tap(); setRemember(!remember); }} style={st.remember}>
          <Ionicons name={remember ? 'checkbox' : 'square-outline'} size={22} color={remember ? C.accent : C.muted} />
          <Text style={st.rememberT}>{t.rememberCat.replace('{m}', merchant.trim())}</Text>
        </Pressable>
      )}
      <DateTimeField label={t.date} mode="date" value={ts} onChange={v => { const n = new Date(v); const o = new Date(ts); n.setHours(o.getHours(), o.getMinutes(), 0, 0); setTs(n.getTime()); }} />
      <Field label={t.note} value={note} onChangeText={setNote} multiline />
      {err ? <Text style={{ color: C.danger, textAlign: 'center' }}>{err}</Text> : null}
      {x && (
        <Btn kind="danger" icon="trash-outline" title={t.delete}
          onPress={() => confirm(t.deleteOpQ, t.delete, t.cancel, () => { deleteTxn(x.id); onClose(); })} />
      )}
    </Sheet>
  );
}

// ---------------- categories ----------------
function CatEditor({ cat, onClose }: { cat: Category | 'new-exp' | 'new-inc' | null; onClose: () => void }) {
  const t = useT();
  const { settings } = useStore();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('cart');
  const [color, setColor] = useState(CAT_COLORS[0]);
  const [limit, setLimit] = useState('');
  const isNew = typeof cat === 'string';
  const kind: TxnKind = cat === 'new-inc' ? 'inc' : cat === 'new-exp' ? 'exp' : (cat as Category | null)?.kind ?? 'exp';
  useEffect(() => {
    if (!cat) return;
    if (typeof cat === 'string') { setName(''); setIcon(kind === 'exp' ? 'cart' : 'cash'); setColor(CAT_COLORS[Math.floor(Math.random() * CAT_COLORS.length)]); setLimit(''); }
    else { setName(catName(cat, t)); setIcon(cat.icon); setColor(cat.color); setLimit(cat.limit ? String(cat.limit) : ''); }
  }, [cat]); // eslint-disable-line react-hooks/exhaustive-deps
  function save() {
    const base: Category = isNew ? { id: 'c_' + uid(), icon, color, kind } : (cat as Category);
    const nm = name.trim();
    const keepKey = !isNew && base.key && nm === t.cat[base.key];
    upsertCat({ ...base, icon, color, name: keepKey ? undefined : nm || catName(base, t), limit: kind === 'exp' ? parseNum(limit) || undefined : undefined });
    onClose();
  }
  const c = cat && typeof cat !== 'string' ? cat : null;
  const builtinOther = c?.id === OTHER_EXP || c?.id === OTHER_INC;
  return (
    <Sheet visible={!!cat} title={isNew ? t.addCat : t.editCat} onClose={onClose} onSave={save} saveLabel={t.save} cancelLabel={t.cancel}>
      <View style={{ alignItems: 'center' }}><CatIcon cat={{ id: '', icon, color, kind }} size={64} /></View>
      <Field label={t.catName} value={name} onChangeText={setName} />
      {kind === 'exp' && <Field label={`${t.limit} (${t.limitHint})`} value={limit} onChangeText={setLimit} numeric placeholder="0" suffix={settings.currency} />}
      <Text style={st.lbl}>{t.color}</Text>
      <View style={st.chips}>
        {CAT_COLORS.map(x => (
          <Pressable key={x} onPress={() => { tap(); setColor(x); }} style={[st.colorDot, { backgroundColor: x }, x === color && { borderColor: C.text }]} />
        ))}
      </View>
      <Text style={st.lbl}>{t.icon}</Text>
      <View style={st.chips}>
        {CAT_ICONS.map(x => (
          <Pressable key={x} onPress={() => { tap(); setIcon(x); }} style={[st.iconCell, x === icon && { borderColor: color, backgroundColor: color + '22' }]}>
            <Ionicons name={x as any} size={22} color={x === icon ? color : C.muted} />
          </Pressable>
        ))}
      </View>
      {c && !builtinOther && (
        <Btn kind="danger" icon="trash-outline" title={t.delete} onPress={() => confirm(t.deleteCatQ, t.delete, t.cancel, () => { deleteCat(c.id); onClose(); })} />
      )}
    </Sheet>
  );
}

export function CatsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { cats, settings } = useStore();
  const [edit, setEdit] = useState<Category | 'new-exp' | 'new-inc' | null>(null);
  const list = (k: TxnKind) => cats.filter(c => c.kind === k);
  return (
    <Sheet visible={visible} title={t.cats} onClose={onClose} cancelLabel={t.close}>
      <Card style={{ padding: 0 }}>
        <Row label={t.budget} sub={t.budgetHint}><NumInput value={settings.budget} onChange={n => updateSettings({ budget: n })} suffix={settings.currency} /></Row>
      </Card>
      {(['exp', 'inc'] as TxnKind[]).map(k => (
        <View key={k}>
          <Label>{k === 'exp' ? t.expenses : t.incomes}</Label>
          <Card style={{ padding: 0 }}>
            {list(k).map((c, i) => (
              <View key={c.id}>
                {i > 0 && <Sep />}
                <Pressable onPress={() => { tap(); setEdit(c); }} style={st.catRow}>
                  <CatIcon cat={c} size={32} />
                  <Text style={st.catRowT}>{catName(c, t)}</Text>
                  {c.limit ? <Text style={[st.catRowS, num]}>{fmtMoney(c.limit, settings.currency, true)}</Text> : null}
                  <Ionicons name="chevron-forward" size={18} color={C.dim} />
                </Pressable>
              </View>
            ))}
          </Card>
          <Btn kind="ghost" small icon="add" title={t.addCat} onPress={() => setEdit(k === 'exp' ? 'new-exp' : 'new-inc')} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        </View>
      ))}
      <CatEditor cat={edit} onClose={() => setEdit(null)} />
    </Sheet>
  );
}

// ---------------- subscriptions ----------------
type SubTarget = { sub?: Sub; preset?: Partial<Sub> } | null;
function SubEditor({ target, onClose }: { target: SubTarget; onClose: () => void }) {
  const t = useT();
  const { cats, settings } = useStore();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [catId, setCatId] = useState('c_subs');
  const [period, setPeriod] = useState<SubPeriod>('month');
  const [next, setNext] = useState(Date.now());
  const [auto, setAuto] = useState(true);
  const [active, setActive] = useState(true);
  useEffect(() => {
    if (!target) return;
    const s = { ...(target.preset ?? {}), ...(target.sub ?? {}) };
    setName(s.name ?? ''); setAmount(s.amount ? String(s.amount).replace('.', ',') : ''); setCatId(s.catId && cats.some(c => c.id === s.catId) ? s.catId : cats.some(c => c.id === 'c_subs') ? 'c_subs' : OTHER_EXP);
    setPeriod(s.period ?? 'month'); setNext(s.next ? fromKey(s.next).getTime() : Date.now()); setAuto(s.auto ?? true); setActive(s.active ?? true);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  function save() {
    const a = parseNum(amount);
    if (!name.trim() || !(a > 0)) return;
    const same = target?.sub && target.sub.next === dayKey(next) && target.sub.period === period;
    upsertSub({ id: target?.sub?.id ?? uid(), day: same ? target!.sub!.day : undefined, name: name.trim(), amount: Math.round(a * 100) / 100, catId, period, next: dayKey(next), auto, active });
    setTimeout(postSubs, 0);
    onClose();
  }
  const sw = (v: boolean, f: (v: boolean) => void) => <Switch value={v} onValueChange={x => { tap(); f(x); }} trackColor={{ true: C.money, false: C.card2 }} />;
  return (
    <Sheet visible={!!target} title={target?.sub ? t.editSub : t.addSub} onClose={onClose} onSave={save} saveLabel={t.save} cancelLabel={t.cancel}>
      <Field label={t.subName} value={name} onChangeText={setName} placeholder="Netflix, Spotify, Київстар…" />
      <Field label={t.amount} value={amount} onChangeText={setAmount} numeric placeholder="0" suffix={settings.currency} />
      <Text style={st.lbl}>{t.period}</Text>
      <Segmented value={period} onChange={setPeriod} options={[{ value: 'week', label: t.pWeek }, { value: 'month', label: t.pMonth }, { value: 'year', label: t.pYear }]} />
      <DateTimeField label={t.nextPay} mode="date" value={next} onChange={setNext} />
      <View style={{ gap: 6 }}>
        <Text style={st.lbl}>{t.category}</Text>
        <CatChips cats={cats} kind="exp" value={catId} onChange={setCatId} t={t} />
      </View>
      <Card style={{ padding: 0 }}>
        <Row label={t.autoPost} sub={t.autoPostHint}>{sw(auto, setAuto)}</Row>
        <Sep />
        <Row label={t.active}>{sw(active, setActive)}</Row>
      </Card>
      {target?.sub && (
        <Btn kind="danger" icon="trash-outline" title={t.delete} onPress={() => confirm(t.deleteSubQ, t.delete, t.cancel, () => { deleteSub(target.sub!.id); onClose(); })} />
      )}
    </Sheet>
  );
}

export const daysUntil = (key: string) => Math.round((fromKey(key).getTime() - fromKey(dayKey(Date.now())).getTime()) / 86400000);
export const whenLabel = (key: string, t: T) => {
  const n = daysUntil(key);
  if (n <= 0) return t.todayL;
  if (n === 1) return t.tomorrow;
  if (n < 7) return t.inDays.replace('{n}', String(n));
  const d = fromKey(key); return `${d.getDate()} ${t.monthsGen[d.getMonth()]}`;
};

export function SubsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const { subs, txns, cats, settings } = useStore();
  const [edit, setEdit] = useState<SubTarget>(null);
  const cur = settings.currency;
  const catById = useMemo(() => new Map(cats.map(c => [c.id, c])), [cats]);
  const found = useMemo(() => (visible ? detectSubs(txns, subs) : []), [visible, txns, subs]);
  const total = subs.filter(s => s.active).reduce((a, s) => a + monthlyCost(s), 0);
  const sorted = [...subs].sort((a, b) => Number(b.active) - Number(a.active) || a.next.localeCompare(b.next));
  const per = { week: t.pWeek, month: t.pMonth, year: t.pYear };
  return (
    <Sheet visible={visible} title={t.subsTitle} onClose={onClose} cancelLabel={t.close}>
      <Card>
        <Text style={st.lbl}>{t.subsMonthly}</Text>
        <Text style={[st.big, num]}>{fmtMoney(total, cur)}</Text>
      </Card>
      {sorted.length ? (
        <Card style={{ padding: 0 }}>
          {sorted.map((s, i) => (
            <View key={s.id}>
              {i > 0 && <Sep />}
              <Pressable onPress={() => { tap(); setEdit({ sub: s }); }} style={[st.catRow, !s.active && { opacity: 0.45 }]}>
                <CatIcon cat={catById.get(s.catId)} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={st.catRowT}>{s.name}</Text>
                  <Text style={st.catRowS}>{per[s.period]} · {whenLabel(s.next, t)}</Text>
                </View>
                <Text style={[st.amt, num]}>{fmtMoney(s.amount, cur)}</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      ) : <Text style={st.empty}>{t.noSubs}</Text>}
      <Btn icon="add" title={t.addSub} onPress={() => setEdit({})} />
      {found.length > 0 && (
        <View>
          <Label>{t.foundSubs}</Label>
          <Card style={{ padding: 0 }}>
            {found.map((f, i) => (
              <View key={f.merchant}>
                {i > 0 && <Sep />}
                <View style={st.catRow}>
                  <CatIcon cat={catById.get(f.catId)} size={32} />
                  <View style={{ flex: 1 }}>
                    <Text style={st.catRowT}>{f.merchant}</Text>
                    <Text style={[st.catRowS, num]}>{fmtMoney(f.amount, cur)} / {t.pMonth.toLowerCase()}</Text>
                  </View>
                  <Btn small kind="ghost" title={t.addAsSub} onPress={() => {
                    // next payment still ahead: past months are already in the journal
                    const last = dayKey(f.last), today = dayKey(Date.now()), day = Number(last.slice(8));
                    let next = nextDate(last, 'month', day);
                    while (next < today) next = nextDate(next, 'month', day);
                    setEdit({ preset: { name: f.merchant, amount: f.amount, catId: f.catId, period: 'month', next } });
                  }} />
                </View>
              </View>
            ))}
          </Card>
        </View>
      )}
      <SubEditor target={edit} onClose={() => setEdit(null)} />
    </Sheet>
  );
}

// ---------------- automatic capture setup ----------------
// Link to the shared iCloud shortcut with the ready automation. Kept in the repo, so it can be set without a new build.
const REMOTE = [
  'https://raw.githubusercontent.com/Charly818/veltroup-app/main/shiftbook/remote.json',
  'https://raw.githubusercontent.com/Charly818/veltroup-app/claude/project-thread-08o9sq/shiftbook/remote.json',
];
let cachedUrl = '';
function useShortcutUrl(enabled: boolean) {
  const [url, setUrl] = useState(cachedUrl);
  useEffect(() => {
    if (!enabled || cachedUrl) return;
    let alive = true;
    (async () => {
      for (const u of REMOTE) {
        try {
          const r = await fetch(u, { cache: 'no-store' });
          if (!r.ok) continue;
          const j = await r.json();
          const v = typeof j?.applePayShortcut === 'string' ? j.applePayShortcut : '';
          if (/^https:\/\/(www\.)?icloud\.com\/shortcuts\//.test(v)) { cachedUrl = v; if (alive) setUrl(v); return; }
        } catch {}
      }
    })();
    return () => { alive = false; };
  }, [enabled]);
  return url;
}

export function AutoSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const t = useT();
  const [enabled, setEnabled] = useState(false);
  const [allApps, setAllAppsState] = useState(false);
  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const check = () => { setEnabled(BankNotifs.isEnabled()); setAllAppsState(BankNotifs.getAllApps()); };
    check();
    const id = setInterval(check, 1500);
    return () => clearInterval(id);
  }, [visible]);
  const android = Platform.OS === 'android';
  const shortcutUrl = useShortcutUrl(visible && !android);
  const steps = android ? t.anSteps : t.apSteps;
  return (
    <Sheet visible={visible} title={t.autoTitle} onClose={onClose} cancelLabel={t.close}>
      <View style={st.hero}>
        <View style={st.heroIcon}><Ionicons name={android ? 'notifications' : 'logo-apple'} size={30} color="#111" /></View>
        <Text style={st.heroT}>{android ? t.anHint : t.apHint}</Text>
      </View>
      {!android && shortcutUrl ? (
        <View style={{ gap: 8 }}>
          <Btn icon="download-outline" title={t.apInstall} onPress={() => { updateSettings({ autoCardHidden: true }); Linking.openURL(shortcutUrl).catch(() => {}); }} />
          <Text style={st.note}>{t.apInstallHint}</Text>
          <Label>{t.apManual}</Label>
        </View>
      ) : null}
      <Card style={{ gap: 14 }}>
        {steps.map((s, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={st.stepN}><Text style={st.stepNT}>{i + 1}</Text></View>
            <Text style={st.stepT}>{s}</Text>
          </View>
        ))}
      </Card>
      {android ? (
        <>
          {enabled
            ? <View style={st.okRow}><Ionicons name="checkmark-circle" size={22} color={C.money} /><Text style={st.okT}>{t.anEnabled}</Text></View>
            : <Btn icon="notifications-outline" title={t.anGrant} onPress={() => { updateSettings({ autoCardHidden: true }); BankNotifs.openSettings(); }} />}
          <Card style={{ padding: 0 }}>
            <Row label={t.anAllApps} sub={t.anAllAppsHint}>
              <Switch value={allApps} onValueChange={v => { tap(); BankNotifs.setAllApps(v); setAllAppsState(v); }} trackColor={{ true: C.money, false: C.card2 }} />
            </Row>
          </Card>
          <Text style={st.note}>{t.anPrivacy}</Text>
        </>
      ) : (
        <>
          <Text style={st.note}>{t.apAlt}</Text>
          <Btn kind={shortcutUrl ? 'ghost' : 'primary'} icon="open-outline" title={t.apOpen} onPress={() => { updateSettings({ autoCardHidden: true }); Linking.openURL('shortcuts://').catch(() => {}); }} />
          <Text style={st.note}>{t.apNote}</Text>
          <Text style={st.note}>{t.apPrivacy}</Text>
        </>
      )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  lbl: { color: C.muted, fontSize: 13, marginLeft: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, backgroundColor: C.card2, borderWidth: 1.5, borderColor: 'transparent' },
  chipText: { color: C.text, fontSize: 14, fontWeight: '600' },
  amountWrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  amountSign: { fontSize: 34, fontWeight: '800', marginBottom: 6 },
  srcBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: C.card2, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  srcT: { color: C.muted, fontSize: 13, fontWeight: '600' },
  remember: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  rememberT: { color: C.text, fontSize: 15, flex: 1 },
  colorDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 3, borderColor: 'transparent' },
  iconCell: { width: 46, height: 46, borderRadius: 12, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11 },
  catRowT: { color: C.text, fontSize: 16, flex: 1 },
  catRowS: { color: C.muted, fontSize: 13 },
  amt: { color: C.text, fontSize: 16, fontWeight: '700' },
  big: { color: C.text, fontSize: 28, fontWeight: '800', marginTop: 4 },
  empty: { color: C.muted, textAlign: 'center', marginVertical: 8 },
  hero: { alignItems: 'center', gap: 12, paddingVertical: 6 },
  heroIcon: { width: 64, height: 64, borderRadius: 20, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  heroT: { color: C.text, fontSize: 17, fontWeight: '600', textAlign: 'center', lineHeight: 23 },
  stepN: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  stepNT: { color: C.accent, fontWeight: '800' },
  stepT: { color: C.text, fontSize: 15, lineHeight: 21, flex: 1 },
  note: { color: C.muted, fontSize: 13, lineHeight: 19, textAlign: 'center', paddingHorizontal: 8 },
  okRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  okT: { color: C.money, fontSize: 16, fontWeight: '700' },
});

// ---------------- bank statement import ----------------
export function ImportSheet({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const t = useT();
  const { txns, rules, cats, settings } = useStore();
  const [rows, setRows] = useState<StmtRow[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickFor, setPickFor] = useState<string | null>(null);
  const catById = useMemo(() => new Map(cats.map(c => [c.id, c])), [cats]);
  useEffect(() => { if (visible) { setRows(null); setErr(''); } }, [visible]);

  async function pick() {
    setErr('');
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: '*/*' }).catch(() => null);
    if (!r || r.canceled || !r.assets?.[0]) return;
    setBusy(true);
    try {
      const a = r.assets[0];
      const bytes = Platform.OS === 'web' && a.file ? new Uint8Array(await a.file.arrayBuffer()) : await new FSFile(a.uri).bytes();
      const res = parseStatement(bytes, txns, rules, cats);
      if (res.error) setErr(res.error === 'pdf' ? t.stmtPdf : res.error === 'empty' ? t.stmtEmpty : t.stmtFormat);
      else if (!await convertRows(res.rows, homeCode(settings.currency), convert)) setErr(t.fxOffline);
      else { markDups(res.rows, txns); setRows(res.rows); }
    } catch { setErr(t.stmtFormat); }
    setBusy(false);
  }
  const sel = rows?.filter(r => r.selected).length ?? 0;
  const save = () => {
    if (!rows || !sel) return;
    addTxns(rowsToTxns(rows));
    onDone(sel); onClose();
  };
  const toggle = (k: string) => setRows(rs => rs!.map(r => (r.key === k ? { ...r, selected: !r.selected } : r)));
  const setAll = (v: boolean) => setRows(rs => rs!.map(r => ({ ...r, selected: v && !r.dup })));
  const cur = settings.currency;
  const pickRow = rows?.find(r => r.key === pickFor);

  return (
    <Sheet visible={visible} title={t.stmtTitle} onClose={onClose} onSave={rows ? save : undefined} saveLabel={t.stmtSave.replace('{n}', String(sel))} cancelLabel={t.cancel}>
      {!rows ? (
        <>
          <View style={st.hero}>
            <View style={st.heroIcon}><Ionicons name="document-text" size={30} color="#111" /></View>
            <Text style={st.heroT}>{t.stmtHint}</Text>
          </View>
          <Btn icon="folder-open-outline" title={busy ? '…' : t.stmtPick} onPress={pick} />
          {err ? <Text style={{ color: C.danger, textAlign: 'center' }}>{err}</Text> : null}
          <Text style={st.note}>{t.stmtHow}</Text>
        </>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Stat label={t.stmtNew} v={rows.filter(r => !r.dup && !r.transfer).length} color={C.money} />
            <Stat label={t.stmtDup} v={rows.filter(r => r.dup).length} />
            <Stat label={t.stmtTransfer} v={rows.filter(r => r.transfer && !r.dup).length} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn small kind="ghost" title={t.stmtSelectAll} onPress={() => setAll(true)} />
            <Btn small kind="ghost" title={t.stmtSelectNone} onPress={() => setAll(false)} />
          </View>
          <Card style={{ padding: 0 }}>
            {rows.slice(0, 400).map((r, i) => {
              const c = catById.get(r.catId);
              const d = new Date(r.ts);
              return (
                <View key={r.key}>
                  {i > 0 && <Sep />}
                  <View style={[st.catRow, !r.selected && { opacity: 0.45 }]}>
                    <Pressable hitSlop={6} onPress={() => { tap(); toggle(r.key); }}>
                      <Ionicons name={r.selected ? 'checkbox' : 'square-outline'} size={22} color={r.selected ? C.accent : C.muted} />
                    </Pressable>
                    <Pressable hitSlop={4} onPress={() => { tap(); setPickFor(r.key); }}><CatIcon cat={c} size={32} /></Pressable>
                    <Pressable style={{ flex: 1 }} onPress={() => { tap(); toggle(r.key); }}>
                      <Text style={st.catRowT} numberOfLines={1}>{r.merchant || catName(c, t)}</Text>
                      <Text style={[st.catRowS, !r.guessed && r.kind === 'exp' && { color: C.accent }]} numberOfLines={1}>
                        {d.getDate()} {t.monthsGen[d.getMonth()]} · {r.kind === 'exp' && !r.guessed ? t.needCat : catName(c, t)}{r.origCur && r.origAmount ? ` · ${fmtMoney(r.origAmount, curSymbol(r.origCur))}` : ''}
                        {r.dup ? ` · ${t.dupBadge}` : r.transfer ? ` · ${t.transferBadge}` : ''}
                      </Text>
                    </Pressable>
                    <Text style={[st.amt, num, r.kind === 'inc' && { color: C.money }]}>{r.kind === 'exp' ? '−' : '+'}{fmtMoney(r.amount, cur)}</Text>
                  </View>
                </View>
              );
            })}
          </Card>
        </>
      )}
      <Sheet visible={!!pickRow} title={t.category} onClose={() => setPickFor(null)} cancelLabel={t.close}>
        {pickRow && <Text style={st.catRowT}>{pickRow.merchant}</Text>}
        {pickRow && (
          <CatChips cats={cats} kind={pickRow.kind} value={pickRow.catId} t={t} onChange={id => {
            const m = normMerchant(pickRow.merchant);
            // same merchant in this file gets the same category
            setRows(rs => rs!.map(r => (r.key === pickRow.key || (m && normMerchant(r.merchant) === m && r.kind === pickRow.kind) ? { ...r, catId: id, guessed: true } : r)));
            if (m && pickRow.kind === 'exp') learnRule(pickRow.merchant, id);
            setPickFor(null);
          }} />
        )}
      </Sheet>
    </Sheet>
  );
}

const Stat = ({ label, v, color }: { label: string; v: number; color?: string }) => (
  <Card style={{ flex: 1, padding: 12 }}>
    <Text style={st.catRowS}>{label}</Text>
    <Text style={[st.big, num, { fontSize: 22 }, color ? { color } : null]}>{v}</Text>
  </Card>
);
