/** Лінія маршруту для картинки «Поділитися». Тести: tests/velotrek-health.test.mjs */
import { haversine, type Pt } from './geo.ts';

/** Радіус навколо старту й фінішу, якого на картинці не видно (там може бути дім). */
export const HIDE_RADIUS = 300;
const MAX_POINTS = 500;

export type RouteLine = { pts: [number, number][]; spd: number };
export type Box = { x: number; y: number; w: number; h: number };

/**
 * Відрізки маршруту, вписані в box; spd (м/с) задає колір відрізка.
 * З hide пропадають усі точки біля старту й фінішу, навіть якщо маршрут повертається туди посеред поїздки.
 * Порожній масив: показувати нічого (уся поїздка поруч із домом).
 */
export function routeLines(points: Pt[], box: Box, hide: boolean): RouteLine[] {
  const ends = [points[0], points[points.length - 1]];
  const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const runs: Pt[][] = [[]];
  let skipped = 0;
  points.forEach((p, i) => {
    const hidden = hide && ends.some(e => haversine(e, p) < HIDE_RADIUS);
    if (p.brk || hidden) { if (runs[runs.length - 1].length) runs.push([]); skipped = 0; }
    if (hidden) return;
    const edge = i === points.length - 1 || !!points[i + 1].brk;
    if (skipped === 0 || edge) runs[runs.length - 1].push(p);
    skipped = (skipped + 1) % step;
  });
  const shown = runs.filter(r => r.length > 1);
  const all = shown.flat();
  if (!all.length) return [];

  const k = Math.cos((all[0].lat * Math.PI) / 180);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of all) {
    minX = Math.min(minX, p.lon * k); maxX = Math.max(maxX, p.lon * k);
    minY = Math.min(minY, -p.lat); maxY = Math.max(maxY, -p.lat);
  }
  const s = Math.min(box.w / (maxX - minX || 1e-9), box.h / (maxY - minY || 1e-9));
  const ox = box.x + (box.w - (maxX - minX) * s) / 2, oy = box.y + (box.h - (maxY - minY) * s) / 2;
  const at = (p: Pt): [number, number] => [ox + (p.lon * k - minX) * s, oy + (-p.lat - minY) * s];

  // сусідні точки схожої швидкості йдуть однією лінією
  const out: RouteLine[] = [];
  for (const run of shown) {
    let cur: RouteLine | null = null;
    for (let i = 1; i < run.length; i++) {
      const spd = Math.round((run[i].spd * 3.6) / 3) * 3 / 3.6;
      if (!cur || cur.spd !== spd) { cur = { pts: [at(run[i - 1])], spd }; out.push(cur); }
      cur.pts.push(at(run[i]));
    }
  }
  return out;
}
