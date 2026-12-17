import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Marker } from '../map';
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg';
import { angDiff, MyLocation } from '../useMyLocation';
import { C } from '../theme';

const S = 34;   // розмір стрілки
const BOX = 56; // разом із сяйвом

/** Чорно-зелена навігаційна стрілка замість синьої крапки. */
export function UserArrow({ loc, mapHeading }: { loc: MyLocation; mapHeading: number }) {
  // Android (Google Maps): маркер плаский і обертається сам, вигляд малюємо один раз.
  // iOS (Apple Maps): rotation/flat не підтримуються, тож обертаємо саму стрілку з урахуванням повороту карти.
  // Android тепер MapLibre (view-маркер без rotation), тож обертаємо саму стрілку, як на iOS.
  const android = false;
  const [track, setTrack] = useState(true);
  useEffect(() => { const t = setTimeout(() => setTrack(false), 500); return () => clearTimeout(t); }, []);

  // без стрибка 359° → 0°: накопичуємо кут
  const angle = useRef(loc.heading);
  angle.current += angDiff(angle.current, loc.heading);
  const screen = angle.current - (android ? 0 : mapHeading);

  return (
    <Marker
      coordinate={{ latitude: loc.lat, longitude: loc.lon }}
      anchor={{ x: 0.5, y: 0.5 }}
      flat
      rotation={android ? angle.current : 0}
      tracksViewChanges={track}
      zIndex={1000}
    >
      <View style={{ width: BOX, height: BOX, transform: android ? [] : [{ rotate: `${screen}deg` }] }}>
        <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0.35" stopColor={C.accent} stopOpacity={0.35} />
              <Stop offset="1" stopColor={C.accent} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={BOX / 2} cy={BOX / 2} r={BOX / 2} fill="url(#glow)" />
          <Path
            d={arrowPath(BOX / 2, BOX / 2, S)}
            fill="#0A0B0D" stroke={C.accent} strokeWidth={2.2} strokeLinejoin="round"
          />
        </Svg>
      </View>
    </Marker>
  );
}

/** Шеврон-стрілка, вістрям угору (на північ). */
function arrowPath(cx: number, cy: number, s: number) {
  const h = s / 2;
  const top = cy - h, bottom = cy + h * 0.85, notch = cy + h * 0.35, w = h * 0.8;
  return `M${cx},${top} L${cx + w},${bottom} L${cx},${notch} L${cx - w},${bottom} Z`;
}
