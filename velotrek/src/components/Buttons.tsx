import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { C } from '../theme';
import { usePulse } from './anim';

/** Пружинне натискання для будь-якої кнопки. */
function usePress() {
  const s = useRef(new Animated.Value(1)).current;
  return {
    scale: s,
    onPressIn: () => Animated.spring(s, { toValue: 0.92, useNativeDriver: true, speed: 40 }).start(),
    onPressOut: () => Animated.spring(s, { toValue: 1, useNativeDriver: true, friction: 4 }).start(),
  };
}

/** Велика кнопка «Старт» з хвилями, що розходяться. */
export function StartButton({ onPress }: { onPress: () => void }) {
  const p = usePress();
  const pulse = usePulse(true, 2200);
  const ring = (offset: number) => {
    const v = Animated.modulo(Animated.add(pulse, offset), 1);
    return {
      opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
      transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
    };
  };
  return (
    <View style={styles.startWrap}>
      <Animated.View style={[styles.ring, ring(0)]} />
      <Animated.View style={[styles.ring, ring(0.5)]} />
      <Pressable
        onPressIn={p.onPressIn} onPressOut={p.onPressOut}
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy); onPress(); }}
      >
        <Animated.View style={{ transform: [{ scale: p.scale }] }}>
          <LinearGradient colors={[C.accent, '#8BE82A']} style={styles.start}>
            <Ionicons name="bicycle" size={30} color="#0A0B0D" />
            <Text style={styles.startText}>СТАРТ</Text>
          </LinearGradient>
        </Animated.View>
      </Pressable>
    </View>
  );
}

type RoundProps = {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string; fg?: string;
};
export function RoundButton({ icon, label, onPress, color = 'rgba(255,255,255,0.1)', fg = C.text }: RoundProps) {
  const p = usePress();
  return (
    <Pressable onPressIn={p.onPressIn} onPressOut={p.onPressOut}
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); onPress(); }}
      style={styles.roundWrap}>
      <Animated.View style={[styles.round, { backgroundColor: color, transform: [{ scale: p.scale }] }]}>
        <Ionicons name={icon} size={30} color={fg} />
      </Animated.View>
      <Text style={styles.roundLabel}>{label}</Text>
    </Pressable>
  );
}

const ACircle = Animated.createAnimatedComponent(Circle);

/** Кнопка «Фініш»: треба утримати, щоб випадково не завершити поїздку. */
export function HoldButton({ onDone, label = 'Утримуйте' }: { onDone: () => void; label?: string }) {
  const prog = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const size = 76, sw = 4, r = (size - sw) / 2, len = 2 * Math.PI * r;

  const begin = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.spring(scale, { toValue: 0.9, useNativeDriver: true }).start();
    Animated.timing(prog, { toValue: 1, duration: 1100, easing: Easing.linear, useNativeDriver: false })
      .start(({ finished }) => {
        if (finished) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          prog.setValue(0);
          scale.setValue(1);
          onDone();
        }
      });
  };
  const cancel = () => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, friction: 4 }).start();
    Animated.timing(prog, { toValue: 0, duration: 250, useNativeDriver: false }).start();
  };

  return (
    <Pressable onPressIn={begin} onPressOut={cancel} style={styles.roundWrap}>
      <Animated.View style={{ transform: [{ scale }], width: size, height: size }}>
        <View style={[styles.round, { backgroundColor: 'rgba(255,77,94,0.18)', position: 'absolute', left: 4, top: 4 }]}>
          <Ionicons name="stop" size={26} color={C.danger} />
        </View>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <ACircle cx={size / 2} cy={size / 2} r={r} stroke={C.danger} strokeWidth={sw} fill="none"
            strokeLinecap="round" strokeDasharray={`${len} ${len}`}
            strokeDashoffset={prog.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })} />
        </Svg>
      </Animated.View>
      <Text style={styles.roundLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  startWrap: { alignItems: 'center', justifyContent: 'center', height: 132, width: 132 },
  ring: { position: 'absolute', width: 112, height: 112, borderRadius: 56, borderWidth: 2, borderColor: C.accent },
  start: { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center' },
  startText: { color: '#0A0B0D', fontWeight: '900', fontSize: 15, letterSpacing: 2, marginTop: 2 },
  roundWrap: { alignItems: 'center', gap: 8 },
  round: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  roundLabel: { color: C.muted, fontSize: 12, fontWeight: '600' },
});
