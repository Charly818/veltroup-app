import { memo, useMemo } from 'react';
import { Polyline } from 'react-native-maps';
import Svg, { Circle, Polyline as SvgLine } from 'react-native-svg';
import { kmh, Pt } from '../geo';
import { C, speedColor } from '../theme';

/** Лінія треку на карті, розфарбована за швидкістю. Розриви після паузи — окремі відрізки. */
export const SpeedTrack = memo(function SpeedTrack({ points, version }: { points: Pt[]; version: number }) {
  const segs = useMemo(() => {
    const out: Pt[][] = [];
    let cur: Pt[] = [];
    for (const p of points) {
      if (p.brk && cur.length) { out.push(cur); cur = []; }
      cur.push(p);
    }
    if (cur.length) out.push(cur);
    return out.filter(s => s.length > 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, version]);

  return (
    <>
      {segs.map((s, i) => (
        <Polyline
          key={`${i}-${s.length}`}
          coordinates={s.map(p => ({ latitude: p.lat, longitude: p.lon }))}
          strokeColors={s.map(p => speedColor(kmh(p.spd)))}
          strokeColor={C.accent}
          strokeWidth={6}
          lineCap="round"
          lineJoin="round"
        />
      ))}
    </>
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
