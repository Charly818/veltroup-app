import {
  isHealthDataAvailable, requestAuthorization,
  queryStatisticsCollectionForQuantity, queryWorkoutSamples,
} from '@kingstinct/react-native-healthkit';

const Q = 'HKQuantityTypeIdentifier';
// [HealthKit type, app field, unit, statistic]
const TYPES = [
  ['ActiveEnergyBurned', 'a', 'kcal', 'cumulativeSum'],
  ['BasalEnergyBurned', 'r', 'kcal', 'cumulativeSum'],
  ['DietaryEnergyConsumed', 'e', 'kcal', 'cumulativeSum'],
  ['DietaryProtein', 'p', 'g', 'cumulativeSum'],
  ['DietaryFatTotal', 'f', 'g', 'cumulativeSum'],
  ['DietaryCarbohydrates', 'c', 'g', 'cumulativeSum'],
  ['DietaryFiber', 'k', 'g', 'cumulativeSum'],
  ['BodyMass', 'm', 'kg', 'mostRecent'],
];
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function readHealth() {
  if (!(await isHealthDataAvailable())) throw new Error('Apple Health is not available');
  await requestAuthorization({ toRead: [...TYPES.map((t) => Q + t[0]), 'HKWorkoutTypeIdentifier'] });
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 97);
  const days = {};
  const day = (d) => (days[key(new Date(d))] ||= {});
  for (const [type, field, unit, stat] of TYPES) {
    const rows = await queryStatisticsCollectionForQuantity(
      Q + type, [stat], start, { day: 1 },
      { unit, filter: { date: { startDate: start, endDate: now } } },
    );
    for (const row of rows) {
      const q = stat === 'mostRecent' ? row.mostRecentQuantity : row.sumQuantity;
      if (q && row.startDate) day(row.startDate)[field] = field === 'm' ? Math.round(q.quantity * 10) / 10 : Math.round(q.quantity);
    }
  }
  const workouts = await queryWorkoutSamples({ limit: 0, filter: { date: { startDate: start, endDate: now } } });
  for (const w of workouts) { const d = day(w.startDate); d.w = (d.w || 0) + 1; }
  return days;
}
