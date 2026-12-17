export const C = {
  bg: '#0A0B0D',
  card: 'rgba(24,26,31,0.78)',
  cardSolid: '#15171B',
  border: 'rgba(255,255,255,0.08)',
  text: '#F4F5F7',
  muted: '#8B90A0',
  dim: '#4A4F5C',
  accent: '#C6FF3D',
  accent2: '#3DDCFF',
  warn: '#FFB020',
  danger: '#FF4D5E',
};

export const R = { sm: 12, md: 20, lg: 28, xl: 36 };

import { Platform } from 'react-native';

// Android: MapLibre + OpenFreeMap (безкоштовно, без ключа і лімітів). Супутника там немає.
const OFM = 'https://tiles.openfreemap.org/styles/';

/** Пропси MapView для обраної теми карти. */
export type MapThemeName = 'dark' | 'muted' | 'satellite' | 'hybrid';
export function mapThemeProps(t: MapThemeName) {
  if (Platform.OS === 'android') {
    return { mapStyle: OFM + (t === 'muted' ? 'positron' : t === 'dark' ? 'dark' : 'liberty') } as any;
  }
  switch (t) {
    case 'muted': return { mapType: 'mutedStandard', userInterfaceStyle: 'light' } as const;
    case 'satellite': return { mapType: 'satellite', userInterfaceStyle: 'dark' } as const;
    case 'hybrid': return { mapType: 'hybrid', userInterfaceStyle: 'dark' } as const;
    default: return { mapType: 'mutedStandard', userInterfaceStyle: 'dark' } as const;
  }
}

export const num = { fontVariant: ['tabular-nums' as const] };

/** Колір лінії треку залежно від швидкості (км/год). */
const STOPS: [number, [number, number, number]][] = [
  [0, [61, 220, 255]],
  [15, [198, 255, 61]],
  [25, [255, 176, 32]],
  [35, [255, 77, 94]],
];
export function speedColor(kmh: number): string {
  if (kmh <= STOPS[0][0]) return rgb(STOPS[0][1]);
  for (let i = 1; i < STOPS.length; i++) {
    const [s1, c1] = STOPS[i];
    const [s0, c0] = STOPS[i - 1];
    if (kmh <= s1) {
      const k = (kmh - s0) / (s1 - s0);
      return rgb([0, 1, 2].map(j => c0[j] + (c1[j] - c0[j]) * k) as [number, number, number]);
    }
  }
  return rgb(STOPS[STOPS.length - 1][1]);
}
const rgb = (c: [number, number, number]) => `rgb(${c.map(Math.round).join(',')})`;
