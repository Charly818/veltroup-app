/** Android: Health Connect. Пара для iOS: health.ts (Apple Health). */
import {
  deleteRecordsByUuids, ExerciseType, getGrantedPermissions, getSdkStatus, initialize, insertRecords,
  openHealthConnectSettings, Permission, readRecords, RecordingMethod, requestPermission, SdkAvailabilityStatus,
} from 'react-native-health-connect';
import { HealthRide, LOOK_BACK, Span, syncId, totalKcal } from './rideHealth';

const OWN = 'com.ch4r1y.velotrek';
const WRITES = ['ExerciseSession', 'Distance', 'TotalCaloriesBurned'] as const;
const PERMS: Permission[] = [
  ...WRITES.map(recordType => ({ accessType: 'write' as const, recordType })),
  { accessType: 'read', recordType: 'ExerciseSession' }, // лише щоб не дублювати чуже тренування
];

type Granted = Awaited<ReturnType<typeof getGrantedPermissions>>;
const has = (g: Granted, accessType: 'read' | 'write', recordType: string) =>
  g.some(p => p.accessType === accessType && p.recordType === recordType);

async function ready() {
  return (await getSdkStatus()) === SdkAvailabilityStatus.SDK_AVAILABLE && initialize();
}

export type Access = 'ok' | 'denied' | 'unavailable';
export async function access(): Promise<Access> {
  if (!(await ready())) return 'unavailable';
  return has(await getGrantedPermissions(), 'write', 'ExerciseSession') ? 'ok' : 'denied';
}

export async function askAccess(): Promise<Access> {
  const now = await access();
  if (now !== 'denied') return now;
  await requestPermission(PERMS);
  return access();
}

/** Тренування інших програм (годинник, Samsung Health тощо) поруч із поїздкою. */
export async function otherWorkouts(from: number, to: number): Promise<Span[]> {
  if (!has(await getGrantedPermissions(), 'read', 'ExerciseSession')) return [];
  const { records } = await readRecords('ExerciseSession', {
    timeRangeFilter: {
      operator: 'between', startTime: new Date(from - LOOK_BACK).toISOString(), endTime: new Date(to).toISOString(),
    },
  });
  return records
    .filter(w => w.metadata?.dataOrigin !== OWN)
    .map(w => ({ start: Date.parse(w.startTime), end: Date.parse(w.endTime) }));
}

export async function writeRide(r: HealthRide, weight: number) {
  const granted = await getGrantedPermissions();
  const base = {
    startTime: new Date(r.startedAt).toISOString(),
    endTime: new Date(r.endedAt).toISOString(),
    // той самий ключ із новішою версією замінює запис, а не додає другий
    metadata: {
      clientRecordId: syncId(r.id), clientRecordVersion: Date.now(),
      recordingMethod: RecordingMethod.RECORDING_METHOD_ACTIVELY_RECORDED,
    },
  };
  if (has(granted, 'write', 'Distance')) {
    await insertRecords([{ ...base, recordType: 'Distance', distance: { value: r.distance, unit: 'meters' } }]);
  }
  // Саме загальні калорії: Health Connect сам додає спокій решті дня, а якби ми писали активні,
  // VeltroUp брав би лише їх і губив активність із програм, що пишуть тільки загальні.
  if (has(granted, 'write', 'TotalCaloriesBurned')) {
    await insertRecords([{
      ...base, recordType: 'TotalCaloriesBurned', energy: { value: totalKcal(r, weight), unit: 'kilocalories' },
    }]);
  }
  await insertRecords([{ ...base, recordType: 'ExerciseSession', exerciseType: ExerciseType.BIKING }]);
}

export async function removeRide(id: string) {
  const granted = await getGrantedPermissions();
  for (const t of WRITES) {
    if (has(granted, 'write', t)) await deleteRecordsByUuids(t, [], [syncId(id)]);
  }
}

export const HEALTH = {
  into: 'Health Connect',
  inside: 'Health Connect',
  from: 'з Health Connect',
  name: 'Health Connect',
  help: 'Відкрийте Health Connect → «Дозволи додатків» → Velotrek і дозвольте запис тренувань.',
};
export const openHealth = () => { try { openHealthConnectSettings(); } catch {} };
