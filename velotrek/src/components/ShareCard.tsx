import { forwardRef, useMemo } from 'react';
import Svg, { Defs, G, LinearGradient, Polyline, RadialGradient, Rect, Stop, Text } from 'react-native-svg';
import { fmtDate, fmtDuration, fmtKm, kmh, Ride, rideTitle } from '../geo';
import { routeLines } from '../shareRoute';
import { C, speedColor } from '../theme';

export type CardFormat = 'story' | 'square';
export const CARD_W = 1080;
export const cardHeight = (f: CardFormat) => (f === 'story' ? 1920 : 1080);

type Props = { ride: Ride; format: CardFormat; hideEnds: boolean; width: number };

/** Картинка поїздки 1080×1920 або 1080×1080. Без карти й назв місць: лише форма маршруту. */
export const ShareCard = forwardRef<Svg, Props>(function ShareCard({ ride, format, hideEnds, width }, ref) {
  const H = cardHeight(format);
  const story = format === 'story';
  const L = story
    ? { top: 200, route: { x: 130, y: 400, w: 820, h: 760 }, km: 1420, kmSize: 230, stats: 1580, pad: 90 }
    : { top: 120, route: { x: 150, y: 220, w: 780, h: 390 }, km: 810, kmSize: 170, stats: 920, pad: 80 };
  const lines = useMemo(() => routeLines(ride.points, L.route, hideEnds),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ride, format, hideEnds]);
  const avg = ride.movingMs > 0 ? kmh(ride.distance / (ride.movingMs / 1000)) : 0;
  const stats: [string, string][] = [
    ['Час руху', fmtDuration(ride.movingMs)],
    ['Середня, км/год', avg.toFixed(1)],
    ['Макс., км/год', kmh(ride.maxSpeed).toFixed(1)],
    ['Набір, м', Math.round(ride.elevGain).toString()],
  ];
  const col = (CARD_W - L.pad * 2) / stats.length;
  const km = fmtKm(ride.distance);

  return (
    <Svg ref={ref} width={width} height={(width * H) / CARD_W} viewBox={`0 0 ${CARD_W} ${H}`}>
      <Defs>
        <LinearGradient id="cardBg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#12151A" />
          <Stop offset="1" stopColor={C.bg} />
        </LinearGradient>
        <RadialGradient id="cardGlow" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={C.accent} stopOpacity={0.14} />
          <Stop offset="1" stopColor={C.accent} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={CARD_W} height={H} fill="url(#cardBg)" />
      <Rect x={0} y={L.route.y - 160} width={CARD_W} height={L.route.h + 320} fill="url(#cardGlow)" />

      <Text x={L.pad} y={L.top} fill={C.text} fontSize={story ? 64 : 52} fontWeight="900">{rideTitle(ride.startedAt)}</Text>
      <Text x={L.pad} y={L.top + 54} fill={C.muted} fontSize={34} fontWeight="600">{fmtDate(ride.startedAt)}</Text>

      <G fill="none" strokeLinecap="round" strokeLinejoin="round">
        {lines.map((l, i) => (
          <Polyline key={i} points={l.pts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}
            stroke={speedColor(kmh(l.spd))} strokeWidth={story ? 14 : 11} />
        ))}
      </G>

      <Text x={L.pad - 8} y={L.km} fill={C.accent} fontSize={L.kmSize} fontWeight="900">{`${km} км`}</Text>
      {stats.map(([label, value], i) => (
        <G key={label}>
          <Text x={L.pad + i * col} y={L.stats} fill={C.text} fontSize={story ? 52 : 50} fontWeight="800">{value}</Text>
          <Text x={L.pad + i * col} y={L.stats + 44} fill={C.muted} fontSize={26} fontWeight="600">{label}</Text>
        </G>
      ))}
      <Text x={CARD_W - L.pad} y={H - (story ? 150 : 44)} fill={C.muted} fontSize={30} fontWeight="800" textAnchor="end">Velotrek</Text>
    </Svg>
  );
});
