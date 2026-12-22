export type Pt = {
  lat: number;
  lon: number;
  t: number;          // мс
  alt: number | null;
  spd: number;        // м/с
  brk?: boolean;      // перша точка після паузи — розрив лінії
};

export type Split = { km: number; ms: number };

export type Ride = {
  id: string;
  startedAt: number;
  endedAt: number;
  distance: number;   // м
  movingMs: number;
  totalMs: number;
  maxSpeed: number;   // м/с
  elevGain: number;   // м
  kcal: number;
  splits: Split[];
  points: Pt[];
};

export type RideSummary = Omit<Ride, 'points'> & { preview: [number, number][] };

export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const MOVING = 1;   // м/с — нижче вважаємо, що стоїмо

/** Скільки секунд із dt тривав рух на відрізку d метрів (решта — стояння, напр. на світлофорі). */
export const movingTime = (d: number, dt: number, spd: number) =>
  d / dt >= MOVING ? dt : Math.min(dt, d / Math.max(spd, MOVING / 2));

/**
 * Середня швидкість не може перевищувати максимальну. Версії до 1.0.3 додавали відстань
 * без часу під час повільного руху, тож у їхніх поїздках відновлюємо час руху.
 */
export function consistent<T extends Omit<Ride, 'points'>>(r: T): T {
  if (!(r.distance > 0) || r.distance / (r.movingMs / 1000) <= r.maxSpeed * 1.02) return r;
  const need = r.maxSpeed > 0 ? (r.distance / r.maxSpeed) * 1000 : Infinity;
  const movingMs = Math.max(r.movingMs, Math.min(need, r.totalMs));
  return movingMs > 0 ? { ...r, movingMs, maxSpeed: Math.max(r.maxSpeed, r.distance / (movingMs / 1000)) } : r;
}

export const kmh = (ms: number) => ms * 3.6;

export function fmtDuration(ms: number, short = false) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, sec = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  if (short) return h ? `${h} год ${m} хв` : `${m} хв`;
  return h ? `${h}:${p(m)}:${p(sec)}` : `${p(m)}:${p(sec)}`;
}

export const fmtKm = (m: number) => (m / 1000).toFixed(m < 100000 ? 2 : 1);

/** Ккал за MET-таблицею для велосипеда. */
export function metFor(kmhSpeed: number) {
  if (kmhSpeed < 3) return 0;
  if (kmhSpeed < 16) return 4;
  if (kmhSpeed < 19) return 6.8;
  if (kmhSpeed < 22) return 8;
  if (kmhSpeed < 25) return 10;
  if (kmhSpeed < 30) return 12;
  return 15.8;
}

/** Зменшує кількість точок для мініатюри маршруту. */
export function preview(points: Pt[], max = 80): [number, number][] {
  if (!points.length) return [];
  const step = Math.max(1, Math.floor(points.length / max));
  const at = (p: Pt): [number, number] => [Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5))];
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i += step) out.push(at(points[i]));
  const l = points[points.length - 1];
  out.push(at(l));
  return out;
}

export function toGpx(ride: Ride) {
  const segs: string[] = [];
  let cur: string[] = [];
  for (const p of ride.points) {
    if (p.brk && cur.length) { segs.push(cur.join('\n')); cur = []; }
    cur.push(
      `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">` +
      (p.alt != null ? `<ele>${p.alt.toFixed(1)}</ele>` : '') +
      `<time>${new Date(p.t).toISOString()}</time></trkpt>`
    );
  }
  if (cur.length) segs.push(cur.join('\n'));
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Velotrek" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><time>${new Date(ride.startedAt).toISOString()}</time></metadata>
<trk><name>${rideTitle(ride.startedAt)}</name><type>cycling</type>
${segs.map(s => `<trkseg>\n${s}\n</trkseg>`).join('\n')}
</trk></gpx>`;
}

export function rideTitle(ts: number) {
  const h = new Date(ts).getHours();
  const part = h < 5 ? 'Нічна' : h < 12 ? 'Ранкова' : h < 17 ? 'Денна' : h < 22 ? 'Вечірня' : 'Нічна';
  return `${part} поїздка`;
}

export function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString('uk-UA', { weekday: 'short', day: 'numeric', month: 'long' });
}
