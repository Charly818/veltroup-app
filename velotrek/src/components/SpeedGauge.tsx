import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { C, num } from '../theme';
import { useTweenNumber } from './anim';

const APath = Animated.createAnimatedComponent(Path);

const SWEEP = 260; // градусів
function arc(cx: number, cy: number, r: number, from: number, to: number) {
  const p = (a: number) => {
    const rad = ((a - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  };
  const [x1, y1] = p(from), [x2, y2] = p(to);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

type Props = { speed: number; max: number; size?: number; label?: string; dim?: boolean };

/** Дуговий спідометр: значення в км/год, шкала підлаштовується під максимум. */
export function SpeedGauge({ speed, max, size = 230, label = 'км/год', dim }: Props) {
  const scale = Math.max(40, Math.ceil((max + 5) / 10) * 10);
  const stroke = 14;
  const r = size / 2 - stroke;
  const cx = size / 2, cy = size / 2;
  const start = -SWEEP / 2, end = SWEEP / 2;
  const len = (Math.PI * 2 * r * SWEEP) / 360;

  const prog = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(prog, {
      toValue: Math.min(1, speed / scale), duration: 700,
      easing: Easing.out(Easing.cubic), useNativeDriver: false,
    }).start();
  }, [speed, scale, prog]);
  const shown = useTweenNumber(speed, 700);

  // маркер максимальної швидкості
  const maxA = start + (Math.min(1, max / scale)) * SWEEP;
  const mr = ((maxA - 90) * Math.PI) / 180;

  return (
    <View style={{ width: size, height: size * 0.86, alignItems: 'center' }}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id="g" x1="0" y1="1" x2="1" y2="0">
            <Stop offset="0" stopColor={C.accent2} />
            <Stop offset="0.55" stopColor={C.accent} />
            <Stop offset="1" stopColor={C.warn} />
          </LinearGradient>
        </Defs>
        <Path d={arc(cx, cy, r, start, end)} stroke="rgba(255,255,255,0.07)" strokeWidth={stroke}
          strokeLinecap="round" fill="none" />
        <APath
          d={arc(cx, cy, r, start, end)} stroke="url(#g)" strokeWidth={stroke} strokeLinecap="round" fill="none"
          strokeDasharray={`${len} ${len}`}
          strokeDashoffset={prog.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })}
          opacity={dim ? 0.35 : 1}
        />
        {max > 0.5 && (
          <Path
            d={`M ${cx + (r - 12) * Math.cos(mr)} ${cy + (r - 12) * Math.sin(mr)} L ${cx + (r + 12) * Math.cos(mr)} ${cy + (r + 12) * Math.sin(mr)}`}
            stroke={C.danger} strokeWidth={3} strokeLinecap="round"
          />
        )}
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
        <Text style={[styles.value, dim && { color: C.muted }]}>{shown.toFixed(1)}</Text>
        <Text style={styles.label}>{label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', paddingBottom: 10 },
  value: { color: C.text, fontSize: 68, fontWeight: '800', letterSpacing: -2, ...num },
  label: { color: C.muted, fontSize: 14, fontWeight: '600', letterSpacing: 1, marginTop: -4 },
});
