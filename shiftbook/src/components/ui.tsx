import { Ionicons } from '@expo/vector-icons';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Haptics from 'expo-haptics';
import { ComponentRef, createElement, ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';
import {
  Alert, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, View, ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, R } from '../theme';

export const tap = () => { if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {}); };

type Ask = { msg: string; ok: string; cancel: string; onOk: () => void } | null;
let ask: Ask = null; const askSubs = new Set<() => void>();
const setAsk = (a: Ask) => { ask = a; askSubs.forEach(f => f()); };
export function ConfirmHost() {
  const a = useSyncExternalStore(f => { askSubs.add(f); return () => { askSubs.delete(f); }; }, () => ask);
  if (!a) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setAsk(null)}>
      <View style={s.askBg}>
        <View style={s.askBox}>
          <Text style={s.askT}>{a.msg}</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Btn kind="ghost" title={a.cancel} onPress={() => setAsk(null)} style={{ flex: 1 }} small />
            <Btn kind="danger" title={a.ok} onPress={() => { setAsk(null); a.onOk(); }} style={{ flex: 1 }} small />
          </View>
        </View>
      </View>
    </Modal>
  );
}
export function confirm(msg: string, okLabel: string, cancelLabel: string, onOk: () => void) {
  if (Platform.OS === 'web') { setAsk({ msg, ok: okLabel, cancel: cancelLabel, onOk }); return; }
  Alert.alert(msg, undefined, [{ text: cancelLabel, style: 'cancel' }, { text: okLabel, style: 'destructive', onPress: onOk }]);
}

export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => (
  <View style={[s.card, style]}>{children}</View>
);

/** Marks a feature that needs Shiftbook Pro. */
export const ProTag = () => <Text style={s.pro}>PRO</Text>;

export const Label = ({ children }: { children: ReactNode }) => <Text style={s.label}>{children}</Text>;

export function Btn({ title, onPress, icon, kind = 'primary', color, style, small }: {
  title: string; onPress: () => void; icon?: keyof typeof Ionicons.glyphMap; kind?: 'primary' | 'ghost' | 'danger';
  color?: string; style?: StyleProp<ViewStyle>; small?: boolean;
}) {
  const bg = kind === 'primary' ? color ?? C.accent : kind === 'danger' ? 'rgba(255,90,106,0.14)' : C.card2;
  const fg = kind === 'primary' ? '#111' : kind === 'danger' ? C.danger : C.text;
  return (
    <Pressable onPress={() => { tap(); onPress(); }}
      style={({ pressed }) => [s.btn, small && s.btnSmall, { backgroundColor: bg, opacity: pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }, style]}>
      {icon && <Ionicons name={icon} size={small ? 16 : 20} color={fg} />}
      <Text style={[s.btnText, small && { fontSize: 14 }, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Segmented<V extends string | number>({ value, options, onChange }: {
  value: V; options: { value: V; label: string }[]; onChange: (v: V) => void;
}) {
  return (
    <View style={s.seg}>
      {options.map(o => (
        <Pressable key={String(o.value)} onPress={() => { tap(); onChange(o.value); }} style={[s.segItem, o.value === value && s.segOn]}>
          <Text style={[s.segText, o.value === value && { color: C.text }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Field({ label, value, onChangeText, numeric, placeholder, suffix, multiline }: {
  label: string; value: string; onChangeText: (v: string) => void; numeric?: boolean; placeholder?: string; suffix?: string; multiline?: boolean;
}) {
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <View style={s.inputWrap}>
        <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={C.dim}
          keyboardType={numeric ? 'decimal-pad' : 'default'} multiline={multiline} selectTextOnFocus={numeric}
          style={[s.input, multiline && { minHeight: 60, textAlignVertical: 'top' }]} />
        {suffix ? <Text style={s.suffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

const p2 = (n: number) => (n < 10 ? '0' : '') + n;
/** Date or time picker; native iOS compact picker, plain <input> on web. */
export function DateTimeField({ label, value, mode, onChange }: { label: string; value: number; mode: 'date' | 'time'; onChange: (ms: number) => void }) {
  const d = new Date(value);
  let control: ReactNode;
  if (Platform.OS === 'web') {
    const str = mode === 'date' ? `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` : `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    control = createElement('input', {
      type: mode, value: str,
      style: { background: C.card2, color: C.text, border: 'none', borderRadius: 10, padding: '8px 10px', fontSize: 16, colorScheme: 'dark' },
      onChange: (e: any) => {
        const v: string = e.target.value; if (!v) return;
        const n = new Date(value);
        if (mode === 'date') { const [y, m, dd] = v.split('-').map(Number); n.setFullYear(y, m - 1, dd); }
        else { const [h, mi] = v.split(':').map(Number); n.setHours(h, mi, 0, 0); }
        onChange(n.getTime());
      },
    });
  } else if (Platform.OS === 'android') {
    const txt = mode === 'date' ? `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}` : `${p2(d.getHours())}:${p2(d.getMinutes())}`;
    control = (
      <Pressable onPress={() => DateTimePickerAndroid.open({ value: d, mode, is24Hour: true, onChange: (e, date) => { if (e.type === 'set' && date) onChange(date.getTime()); } })}
        style={{ backgroundColor: '#2C303B', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{txt}</Text>
      </Pressable>
    );
  } else {
    control = (
      <DateTimePicker value={d} mode={mode} display="compact" themeVariant="dark" accentColor={C.accent}
        onChange={(_, date) => { if (date) onChange(date.getTime()); }} />
    );
  }
  return (
    <View style={s.dtRow}>
      <Text style={s.dtLabel}>{label}</Text>
      {control}
    </View>
  );
}

/**
 * ScrollView for forms. Android draws edge to edge, so the window no longer shrinks for the keyboard and it covered the
 * lower fields: leave room for it and scroll the focused field above it.
 */
export function FormScroll({ children, contentContainerStyle, iosInsets }: { children: ReactNode; contentContainerStyle?: StyleProp<ViewStyle>; iosInsets?: boolean }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const y = useRef(0);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let timer: ReturnType<typeof setTimeout>;
    const show = Keyboard.addListener('keyboardDidShow', e => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, top, _w, h) => {
          const over = top + h + 24 - e.endCoordinates.screenY;
          if (over > 0) ref.current?.scrollTo({ y: y.current + over, animated: true });
        });
      }, 120);
    });
    return () => { clearTimeout(timer); show.remove(); };
  }, []);
  return (
    <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'android'} style={{ flex: 1 }}>
      <ScrollView ref={ref} contentContainerStyle={contentContainerStyle} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={iosInsets}
        scrollEventThrottle={32} onScroll={e => { y.current = e.nativeEvent.contentOffset.y; }}>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function Sheet({ visible, title, onClose, onSave, saveLabel, cancelLabel, children }: {
  visible: boolean; title: string; onClose: () => void; onSave?: () => void; saveLabel?: string; cancelLabel: string; children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose} transparent={Platform.OS === 'web'}>
      <View style={[s.sheet, Platform.OS === 'web' && { marginTop: 40, borderTopLeftRadius: 20, borderTopRightRadius: 20 }, Platform.OS === 'android' && { paddingTop: insets.top }]}>
        <View style={s.sheetHead}>
          <Pressable onPress={onClose} hitSlop={10}><Text style={s.sheetBtn}>{cancelLabel}</Text></Pressable>
          <Text style={s.sheetTitle} numberOfLines={1}>{title}</Text>
          {onSave ? <Pressable onPress={() => { tap(); onSave(); }} hitSlop={10}><Text style={[s.sheetBtn, { color: C.accent, fontWeight: '700' }]}>{saveLabel}</Text></Pressable>
            : <View style={{ width: 60 }} />}
        </View>
        <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'ios'} style={{ flex: 1 }}>
          <FormScroll contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 14 }}>
            {children}
          </FormScroll>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export function Row({ label, children, onPress, sub }: { label: string; children?: ReactNode; onPress?: () => void; sub?: string }) {
  const body = (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        {sub ? <Text style={s.rowSub}>{sub}</Text> : null}
      </View>
      {children}
    </View>
  );
  return onPress ? <Pressable onPress={() => { tap(); onPress(); }}>{body}</Pressable> : body;
}
export const Sep = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.border, marginLeft: 16 }} />;

export const s = StyleSheet.create({
  askBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  askBox: { backgroundColor: C.card, borderRadius: 20, padding: 20, gap: 18, width: '100%', maxWidth: 360 },
  askT: { color: C.text, fontSize: 17, fontWeight: '600', textAlign: 'center', lineHeight: 23 },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  pro: { color: '#111', backgroundColor: C.accent, fontSize: 9, fontWeight: '800', letterSpacing: 0.4, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 5, overflow: 'hidden' },
  label: { color: C.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8, marginLeft: 4 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 54, borderRadius: R.md, paddingHorizontal: 18 },
  btnSmall: { height: 40, borderRadius: 12, paddingHorizontal: 14 },
  btnText: { fontSize: 17, fontWeight: '700' },
  seg: { flexDirection: 'row', backgroundColor: C.card2, borderRadius: 12, padding: 3 },
  segItem: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 10 },
  segOn: { backgroundColor: '#2C303B' },
  segText: { color: C.muted, fontWeight: '600', fontSize: 14 },
  field: { gap: 6 },
  fieldLabel: { color: C.muted, fontSize: 13, marginLeft: 4 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card2, borderRadius: 12, paddingHorizontal: 14 },
  input: { flex: 1, minWidth: 40, color: C.text, fontSize: 17, paddingVertical: 12 },
  suffix: { color: C.muted, fontSize: 16, marginLeft: 6, flexShrink: 0 },
  dtRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: C.card2, borderRadius: 12, paddingHorizontal: 14, minHeight: 52 },
  dtLabel: { color: C.text, fontSize: 17 },
  sheet: { flex: 1, backgroundColor: C.bg },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  sheetTitle: { color: C.text, fontSize: 17, fontWeight: '700', flex: 1, textAlign: 'center' },
  sheetBtn: { color: C.muted, fontSize: 17, minWidth: 60 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 12, minHeight: 52 },
  rowLabel: { color: C.text, fontSize: 16, flexShrink: 1 },
  rowSub: { color: C.muted, fontSize: 13, marginTop: 2 },
});
