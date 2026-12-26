import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Card, confirm, FormScroll, Label, Row, Segmented, Sep, tap } from '../components/ui';
import { exportCsv, exportOpsCsv } from '../export';
import { parseNum } from '../model';
import { setState, updateSettings, useStore, useT } from '../store';
import { C, num } from '../theme';
import { CURRENCIES } from './Today';
import Constants from 'expo-constants';
import { BankNotifs } from '../autoCapture';
import { MONETIZED, openPaywall, usePro } from '../monetize';
import { useAutomation } from '../pro';

export function NumInput({ value, onChange, suffix }: { value: number; onChange: (n: number) => void; suffix?: string }) {
  const [txt, setTxt] = useState(String(value).replace('.', ','));
  const last = useRef({ txt, value, onChange });
  useEffect(() => { last.current = { txt, value, onChange }; });
  useEffect(() => { setTxt(String(value).replace('.', ',')); }, [value]);
  // leaving the screen with the keyboard open gives no blur event: keep what was typed
  useEffect(() => () => {
    const l = last.current; const n = parseNum(l.txt);
    if (n !== l.value) l.onChange(n);
  }, []);
  return (
    <View style={st.numWrap}>
      <TextInput value={txt} onChangeText={setTxt} onEndEditing={() => onChange(parseNum(txt))} onBlur={() => onChange(parseNum(txt))}
        keyboardType="decimal-pad" selectTextOnFocus style={[st.num, num]} />
      {suffix ? <Text style={st.suffix}>{suffix}</Text> : null}
    </View>
  );
}

function Pro() {
  const t = useT();
  const pro = usePro();
  const open = useAutomation();
  if (!MONETIZED) return null;
  return (
    <Card style={{ padding: 0 }}>
      {pro ? <Row label="Shiftbook Pro"><Text style={{ color: C.money, fontWeight: '700' }}>{t.proActive}</Text></Row>
        : <Row label="Shiftbook Pro" sub={t.proRow} onPress={openPaywall}><Text style={{ color: C.accent, fontWeight: '700' }}>›</Text></Row>}
      {!open && BankNotifs.isEnabled() && <>
        <Sep />
        <Row label={t.proPaused} sub={t.proPausedS} onPress={BankNotifs.openSettings} />
      </>}
    </Card>
  );
}

export function Settings({ top, bottom }: { top: number; bottom: number }) {
  const t = useT();
  const { settings: s, shifts, rates, txns, cats } = useStore();
  const sw = (v: boolean, f: (v: boolean) => void) => (
    <Switch value={v} onValueChange={x => { tap(); f(x); }} trackColor={{ true: C.money, false: C.card2 }} />
  );
  return (
    <FormScroll iosInsets contentContainerStyle={{ paddingTop: top + 12, paddingBottom: bottom + 24, paddingHorizontal: 16, gap: 18 }}>
      <Text style={st.h1}>{t.settings}</Text>
      <Pro />

      <View style={{ gap: 10 }}>
        <Label>{t.currency}</Label>
        <Segmented value={CURRENCIES.includes(s.currency) ? s.currency : CURRENCIES[0]} onChange={c => updateSettings({ currency: c })}
          options={CURRENCIES.map(c => ({ value: c, label: c }))} />
        <Label>{t.language}</Label>
        <Segmented value={s.lang} onChange={l => updateSettings({ lang: l })}
          options={[{ value: 'auto', label: t.langAuto }, { value: 'uk', label: 'Українська' }, { value: 'en', label: 'English' }]} />
      </View>

      <View>
        <Label>{t.timerTitle}</Label>
        <Card style={{ padding: 0 }}>
          <Row label={t.timerEnabled} sub={t.timerHint}>{sw(s.timer, v => updateSettings({ timer: v }))}</Row>
          <Sep />
          <Row label={t.unitsViewT} sub={t.unitsViewH}>{sw(s.unitsView !== false, v => updateSettings({ unitsView: v }))}</Row>
        </Card>
      </View>

      <View>
        <Label>{t.otTitle}</Label>
        <Card style={{ padding: 0 }}>
          <Row label={t.otEnabled}>{sw(s.otEnabled, v => updateSettings({ otEnabled: v }))}</Row>
          {s.otEnabled && <>
            <Sep />
            <Row label={t.otAfter}><NumInput value={s.otAfter} onChange={n => updateSettings({ otAfter: n })} suffix={t.hoursShort} /></Row>
            <Sep />
            <Row label={t.otMult}><NumInput value={s.otMult} onChange={n => updateSettings({ otMult: n || 1 })} suffix="×" /></Row>
          </>}
        </Card>
      </View>

      <View>
        <Label>{t.weekendTitle}</Label>
        <Card style={{ padding: 0 }}>
          <Row label={t.weekendEnabled}>{sw(s.weekendEnabled, v => updateSettings({ weekendEnabled: v }))}</Row>
          {s.weekendEnabled && <>
            <Sep />
            <Row label={t.weekendMult}><NumInput value={s.weekendMult} onChange={n => updateSettings({ weekendMult: n || 1 })} suffix="×" /></Row>
          </>}
        </Card>
      </View>

      <View style={{ gap: 10 }}>
        <Label>{t.rounding}</Label>
        <Segmented value={s.rounding} onChange={r => updateSettings({ rounding: r })}
          options={[0, 5, 10, 15, 30].map(v => ({ value: v, label: v ? `${v} ${t.minShort}` : t.roundNone }))} />
      </View>

      <View>
        <Label>{t.goal}</Label>
        <Card style={{ padding: 0 }}>
          <Row label={t.goal} sub={t.goalHint}><NumInput value={s.goal} onChange={n => updateSettings({ goal: n })} suffix={s.currency} /></Row>
        </Card>
      </View>

      <View>
        <Label>{t.moneyTitle}</Label>
        <Card style={{ padding: 0 }}>
          <Row label={t.budget} sub={t.budgetHint}><NumInput value={s.budget} onChange={n => updateSettings({ budget: n })} suffix={s.currency} /></Row>
          <Sep />
          <Row label={t.moneyShifts}>{sw(s.moneyShifts, v => updateSettings({ moneyShifts: v }))}</Row>
        </Card>
      </View>

      <View>
        <Label>{t.data}</Label>
        <Card style={{ padding: 0 }}>
          <Row label={t.exportAll} onPress={() => exportCsv(shifts, shifts, rates, s, t, 'all')}>
            <Text style={{ color: C.accent, fontWeight: '700' }}>CSV</Text>
          </Row>
          <Sep />
          <Row label={t.exportOps} onPress={() => exportOpsCsv(txns, cats, t, 'all')}>
            <Text style={{ color: C.accent, fontWeight: '700' }}>CSV</Text>
          </Row>
          <Sep />
          <Row label={t.clearAll} onPress={() => confirm(t.clearAllQ, t.delete, t.cancel, () => setState(() => ({ shifts: [], rates: [], active: null, txns: [], subs: [], rules: [], seen: [] })))}>
            <Text style={{ color: C.danger }}>{t.delete}</Text>
          </Row>
        </Card>
      </View>
      <Text style={st.foot}>Shiftbook {Constants.expoConfig?.version ?? ''}{'\n'}{Platform.OS === 'android' ? t.aboutAndroid : t.about}</Text>
    </FormScroll>
  );
}

const st = StyleSheet.create({
  h1: { color: C.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  numWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', backgroundColor: C.card2, borderRadius: 10, paddingHorizontal: 10, width: 110 },
  num: { color: C.text, fontSize: 16, fontWeight: '700', flex: 1, minWidth: 0, textAlign: 'right', paddingVertical: 7 },
  suffix: { color: C.muted, marginLeft: 4, fontSize: 15 },
  foot: { color: C.dim, textAlign: 'center', fontSize: 13, lineHeight: 19 },
});
