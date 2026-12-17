import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, num } from '../theme';

export type ToastMsg = { id: number; title: string; sub?: string };

/** Банер, що виїжджає зверху (напр. «Кілометр 5 · 3:12»). */
export function Toast({ msg }: { msg: ToastMsg | null }) {
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-160)).current;
  const [shown, setShown] = useState<ToastMsg | null>(null);

  useEffect(() => {
    if (!msg) return;
    setShown(msg);
    y.setValue(-160);
    Animated.sequence([
      Animated.spring(y, { toValue: 0, useNativeDriver: true, damping: 14, stiffness: 160 }),
      Animated.delay(3200),
      Animated.timing(y, { toValue: -160, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [msg, y]);

  if (!shown) return null;
  return (
    <Animated.View pointerEvents="none"
      style={[styles.wrap, { top: insets.top + 8, transform: [{ translateY: y }] }]}>
      <BlurView intensity={40} tint="dark" style={styles.card}>
        <View style={styles.icon}><Ionicons name="flag" size={18} color="#0A0B0D" /></View>
        <View>
          <Text style={styles.title}>{shown.title}</Text>
          {shown.sub ? <Text style={styles.sub}>{shown.sub}</Text> : null}
        </View>
      </BlurView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, zIndex: 50 },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 22, overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, backgroundColor: 'rgba(20,22,26,0.6)',
  },
  icon: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 16, fontWeight: '800' },
  sub: { color: C.muted, fontSize: 13, fontWeight: '600', marginTop: 2, ...num },
});
