import { useEffect, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';

/** Плавно «докручує» число до нового значення. */
export function useTweenNumber(target: number, duration = 600) {
  const av = useRef(new Animated.Value(target)).current;
  const [val, setVal] = useState(target);
  useEffect(() => {
    const id = av.addListener(({ value }) => setVal(value));
    return () => av.removeListener(id);
  }, [av]);
  useEffect(() => {
    Animated.timing(av, {
      toValue: target, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    }).start();
  }, [target, duration, av]);
  return val;
}

/** Анімація появи: зсув знизу + прозорість, з затримкою для каскаду. */
export function useEnter(delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay, damping: 16, stiffness: 140, useNativeDriver: true }).start();
  }, [v, delay]);
  return {
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
  };
}

/** Безкінечна пульсація 0→1. */
export function usePulse(active = true, duration = 1600) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) { v.stopAnimation(); v.setValue(0); return; }
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [active, duration, v]);
  return v;
}
