import { memo, useMemo } from 'react';
import { Platform } from 'react-native';
import { Polyline } from '../map';
import Svg, { Circle, Polyline as SvgLine } from 'react-native-svg';
import { kmh, Pt } from '../geo';
import { C, speedColor } from '../theme';

const CHUNK = 400;

/**
 * Лінія треку на карті, розфарбована за швидкістю. Розриви після паузи — окремі відрізки.
 * Ділиться на шматки: під час поїздки перемальовується лише останній, а не весь маршрут.
 * `version` змінюйте, коли додаються точки (масив той самий).
 */
export const SpeedTrack = memo(function SpeedTrack({ points, version }: { points: Pt[]; version: number }) {
  const pieces = useMemo(() => {
    const out: [number, number][] = [];
    let start = 0;
    for (let i = 1; i <= points.length; i++) {
      const end = i === points.length || !!points[i].brk;
      if (!end && i - start < CHUNK) continue;
      if (i - start > 1) out.push([start, i]);
      start = end ? i : i - 1; // сусідні шматки мають спільну точку, щоб лінія не рвалася
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, version]);

  return (
    <>
      {pieces.map(([from, to]) => (
        // Apple Maps не оновлює кольори наявної лінії, тож шматок, що росте, там створюється заново
        <Piece key={Platform.OS === 'ios' ? `${from}-${to}` : from} points={points} from={from} to={to} />
      ))}
    </>
  );
});

const Piece = memo(function Piece({ points, from, to }: { points: Pt[]; from: number; to: number }) {
  const [coords, colors] = useMemo(() => {
    const s = points.slice(from, to);
    return [s.map(p => ({ latitude: p.lat, longitude: p.lon })), s.map(p => speedColor(kmh(p.spd)))];
  }, [points, from, to]);
  return (
    <Polyline coordinates={coords} strokeColors={colors} strokeColor={C.accent} strokeWidth={6}
      lineCap="round" lineJoin="round" />
  );
});

/** Мініатюра маршруту для списку поїздок (без карти, просто SVG). */
export function RouteThumb({ pts, size = 64, color = C.accent }: { pts: [number, number][]; size?: number; color?: string }) {
  const path = useMemo(() => {
    if (pts.length < 2) return null;
    const lat0 = pts[0][0] * (Math.PI / 180);
    const xy = pts.map(([la, lo]) => [lo * Math.cos(lat0), -la]);
    const xs = xy.map(p => p[0]), ys = xy.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY) || 1;
    const pad = 8, k = (size - pad * 2) / span;
    const ox = (size - (maxX - minX) * k) / 2, oy = (size - (maxY - minY) * k) / 2;
    const mapped = xy.map(([x, y]) => [ox + (x - minX) * k, oy + (y - minY) * k]);
    return { d: mapped.map(p => p.join(',')).join(' '), a: mapped[0], b: mapped[mapped.length - 1] };
  }, [pts, size]);

  return (
    <Svg width={size} height={size}>
      {path && (
        <>
          <SvgLine points={path.d} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          <Circle cx={path.a[0]} cy={path.a[1]} r={3.5} fill={C.accent2} />
          <Circle cx={path.b[0]} cy={path.b[1]} r={3.5} fill={C.danger} />
        </>
      )}
    </Svg>
  );
}
