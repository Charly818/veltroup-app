import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export type MyLocation = { lat: number; lon: number; acc: number | null; heading: number };

const MOVING = 1.5; // м/с — швидше їдемо, то беремо курс руху з GPS, інакше компас

/**
 * Поточна позиція й напрямок (градуси від півночі) для власної позначки на карті.
 * Працює, лише коли вже є дозвіл на геолокацію; `recheck` — змініть, щоб перевірити дозвіл знову.
 */
export function useMyLocation(enabledProp: boolean, recheck: unknown): MyLocation | null {
  const [loc, setLoc] = useState<MyLocation | null>(null);
  // у фоні GPS і компас для стрілки не потрібні — не тратимо батарею
  const [fg, setFg] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setFg(s === 'active'));
    return () => sub.remove();
  }, []);
  const enabled = enabledProp && fg;

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let pos: Location.LocationSubscription | null = null;
    let head: Location.LocationSubscription | null = null;
    let last: MyLocation | null = null;
    let compass: number | null = null;
    let moving = false;

    const push = (next: MyLocation) => {
      if (!alive) return;
      const prev = last;
      last = next;
      if (prev && prev.lat === next.lat && prev.lon === next.lon && Math.abs(angDiff(prev.heading, next.heading)) < 3) return;
      setLoc(next);
    };

    (async () => {
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!alive || !perm?.granted) return;
      pos = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 1 },
        l => {
          const c = l.coords;
          moving = c.speed != null && c.speed > MOVING;
          const course = moving && c.heading != null && c.heading >= 0 ? c.heading : null;
          push({
            lat: c.latitude, lon: c.longitude, acc: c.accuracy ?? null,
            heading: course ?? compass ?? last?.heading ?? 0,
          });
        },
      ).catch(() => null);
      if (!alive) { pos?.remove(); return; }
      head = await Location.watchHeadingAsync(h => {
        const v = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
        if (v == null || v < 0) return;
        compass = v;
        if (!moving && last) push({ ...last, heading: v });
      }).catch(() => null);
      if (!alive) head?.remove();
    })();

    return () => { alive = false; pos?.remove(); head?.remove(); };
  }, [enabled, recheck]);

  return enabledProp ? loc : null;
}

/** Різниця кутів у межах −180…180. */
export const angDiff = (a: number, b: number) => ((b - a + 540) % 360) - 180;
