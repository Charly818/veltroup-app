/** Чисті правила запису поїздки в «Здоров'я» / Health Connect. Тести: tests/velotrek-health.test.mjs */
import type { Ride } from './geo';

export type Span = { start: number; end: number };
export type HealthRide = Pick<Ride, 'id' | 'startedAt' | 'endedAt' | 'distance' | 'movingMs' | 'kcal'>;

/** Чи інша програма вже записала це тренування: її записи накривають щонайменше половину поїздки. */
export function recordedElsewhere(ride: Span, others: Span[]) {
  const length = ride.end - ride.start;
  return length > 0 && others.some(o => Math.min(o.end, ride.end) - Math.max(o.start, ride.start) >= length / 2);
}

const HOUR = 3600000;

/**
 * kcal у Velotrek пораховані за MET, тобто разом зі спокоєм (1 MET = 1 ккал/кг/год).
 * «Здоров'я» тримає активні калорії й калорії спокою окремо, тож спокій віднімаємо,
 * інакше VeltroUp порахував би його двічі.
 */
export const activeKcal = (r: HealthRide, weight: number) => Math.max(0, r.kcal - (weight * r.movingMs) / HOUR);

/** Усі калорії від старту до фінішу, разом зі спокоєм під час пауз. */
export const totalKcal = (r: HealthRide, weight: number) =>
  activeKcal(r, weight) + (weight * Math.max(0, r.endedAt - r.startedAt)) / HOUR;

/** За цим ключем знаходимо власний запис, щоб оновити чи видалити саме його. */
export const syncId = (rideId: string) => `velotrek-${rideId}`;

/** Наскільки раніше за поїздку могло початися чуже тренування, що її накриває. */
export const LOOK_BACK = 12 * HOUR;
