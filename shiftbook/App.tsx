import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditTarget, ShiftEditor } from './src/components/ShiftEditor';
import { ConfirmHost, tap } from './src/components/ui';
import { AdBanner, initMonetization } from './src/monetize';
import { Journal } from './src/screens/Journal';
import { Rates } from './src/screens/Rates';
import { Settings } from './src/screens/Settings';
import { Today } from './src/screens/Today';
import { load, useStore, useT } from './src/store';
import { C } from './src/theme';

type Tab = 'today' | 'journal' | 'rates' | 'settings';
const TAB_H = 58;

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Main />
    </SafeAreaProvider>
  );
}

function Main() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const { loaded, rates } = useStore();
  const [tab, setTab] = useState<Tab>('today');
  const [edit, setEdit] = useState<EditTarget>(null);
  const [adH, setAdH] = useState(0);
  const onAdH = useCallback((h: number) => setAdH(h), []);
  useEffect(() => { load(); initMonetization(); }, []);
  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const barH = TAB_H + insets.bottom;
  const bottom = barH + adH;
  const tabs: { key: Tab; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: 'today', label: t.tabToday, icon: 'timer-outline' },
    { key: 'journal', label: t.tabJournal, icon: 'calendar-outline' },
    { key: 'rates', label: t.tabRates, icon: 'cash-outline' },
    { key: 'settings', label: t.tabSettings, icon: 'settings-outline' },
  ];
  const showTabs = rates.length > 0;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {tab === 'today' || !showTabs ? <Today top={insets.top} bottom={bottom} onEdit={setEdit} />
        : tab === 'journal' ? <Journal top={insets.top} bottom={bottom} onEdit={setEdit} />
          : tab === 'rates' ? <Rates top={insets.top} bottom={bottom} />
            : <Settings top={insets.top} bottom={bottom} />}
      <View style={[st.ad, { bottom: showTabs ? barH : insets.bottom }]}><AdBanner onHeight={onAdH} /></View>
      {showTabs && (
        <View style={[st.bar, { paddingBottom: insets.bottom, height: barH }]}>
          {tabs.map(x => {
            const on = x.key === tab;
            return (
              <Pressable key={x.key} style={st.item} onPress={() => { tap(); setTab(x.key); }}>
                <Ionicons name={on ? (x.icon.replace('-outline', '') as any) : x.icon} size={24} color={on ? C.accent : C.muted} />
                <Text style={[st.label, { color: on ? C.accent : C.muted }]}>{x.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <ShiftEditor target={edit} onClose={() => setEdit(null)} />
      <ConfirmHost />
    </View>
  );
}

const st = StyleSheet.create({
  ad: { position: 'absolute', left: 0, right: 0 },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: 'rgba(16,17,22,0.97)', borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: 6 },
  label: { fontSize: 11, fontWeight: '600' },
});
