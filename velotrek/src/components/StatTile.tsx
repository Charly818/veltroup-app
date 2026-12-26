import { Ionicons } from '@expo/vector-icons';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { C, num, R } from '../theme';
import { useEnter } from './anim';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  unit?: string;
  label: string;
  color?: string;
  delay?: number;
  big?: boolean;
};

export function StatTile({ icon, value, unit, label, color = C.accent, delay = 0, big }: Props) {
  const enter = useEnter(delay);
  return (
    <Animated.View style={[styles.tile, enter]}>
      <View style={styles.head}>
        <Ionicons name={icon} size={13} color={color} />
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={[styles.value, big && { fontSize: 30 }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
        {unit ? <Text style={styles.unit}> {unit}</Text> : null}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.045)', borderRadius: R.md,
    paddingVertical: 12, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  label: { color: C.muted, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  value: { color: C.text, fontSize: 22, fontWeight: '700', ...num },
  unit: { color: C.muted, fontSize: 13, fontWeight: '600' },
});
