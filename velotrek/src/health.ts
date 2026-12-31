/** iOS: Apple Health. Пара для Android: health.android.ts (Health Connect). */
import {
  AuthorizationStatus, authorizationStatusFor, ComparisonPredicateOperator, deleteObjects, isHealthDataAvailable,
  queryWorkoutSamples, requestAuthorization, saveWorkoutSample, WorkoutActivityType,
} from '@kingstinct/react-native-healthkit';
import { Linking } from 'react-native';
import { activeKcal, HealthRide, LOOK_BACK, Span, syncId } from './rideHealth';

const WORKOUT = 'HKWorkoutTypeIdentifier';
const DISTANCE = 'HKQuantityTypeIdentifierDistanceCycling';
const ENERGY = 'HKQuantityTypeIdentifierActiveEnergyBurned';
const TYPES = [WORKOUT, DISTANCE, ENERGY] as const;
const OWN = 'com.ch4r1y.velotrek';

const allowed = (t: (typeof TYPES)[number]) => authorizationStatusFor(t) === AuthorizationStatus.sharingAuthorized;

export type Access = 'ok' | 'denied' | 'unavailable';
export async function access(): Promise<Access> {
  if (!isHealthDataAvailable()) return 'unavailable';
  return allowed(WORKOUT) ? 'ok' : 'denied';
}

/** iOS сама показує вікно лише раз, далі повертає попередню відповідь. */
export async function askAccess(): Promise<Access> {
  if (!isHealthDataAvailable()) return 'unavailable';
  await requestAuthorization({ toShare: TYPES, toRead: [WORKOUT] });
  return access();
}

/** Тренування інших програм (зокрема Apple Watch) поруч із поїздкою. */
export async function otherWorkouts(from: number, to: number): Promise<Span[]> {
  const list = await queryWorkoutSamples({
    limit: 0, filter: { date: { startDate: new Date(from - LOOK_BACK), endDate: new Date(to) } },
  });
  return list
    .filter(w => w.sourceRevision.source.bundleIdentifier !== OWN)
    .map(w => ({ start: w.startDate.getTime(), end: w.endDate.getTime() }));
}

export async function writeRide(r: HealthRide, weight: number) {
  const span = { startDate: new Date(r.startedAt), endDate: new Date(r.endedAt) };
  const kcal = activeKcal(r, weight);
  await saveWorkoutSample(
    WorkoutActivityType.cycling,
    [
      ...(allowed(DISTANCE) ? [{ ...span, quantityType: DISTANCE, quantity: r.distance, unit: 'm' } as const] : []),
      ...(allowed(ENERGY) && kcal > 0 ? [{ ...span, quantityType: ENERGY, quantity: kcal, unit: 'kcal' } as const] : []),
    ],
    span.startDate, span.endDate,
    { distance: r.distance, energyBurned: kcal },
    // той самий ключ із новішою версією замінює запис, а не додає другий
    { HKMetadataKeySyncIdentifier: syncId(r.id), HKMetadataKeySyncVersion: Math.floor(Date.now() / 1000), HKIndoorWorkout: false },
  );
}

export async function removeRide(id: string) {
  for (const t of TYPES) {
    if (!allowed(t)) continue;
    await deleteObjects(t, {
      metadata: { withMetadataKey: 'HKMetadataKeySyncIdentifier', operatorType: ComparisonPredicateOperator.equalTo, value: syncId(id) },
    });
  }
}

export const HEALTH = {
  into: '«Здоров\u2019я»', // записати в …
  inside: '«Здоров\u2019ї»', // уже є в …
  from: 'зі «Здоров\u2019я»', // зникне з …
  name: 'Apple Health',
  help: 'Відкрийте «Здоров\u2019я» → ваше фото → «Програми» → Velotrek і ввімкніть запис тренувань.',
};
export const openHealth = () => { Linking.openURL('x-apple-health://').catch(() => {}); };
