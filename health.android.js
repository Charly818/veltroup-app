import {
  getSdkStatus, initialize, requestPermission, getGrantedPermissions,
  aggregateGroupByPeriod, readRecords, openHealthConnectSettings, SdkAvailabilityStatus,
} from 'react-native-health-connect';

// Android version of health.js: reads the same daily numbers from Health Connect,
// which Google Fit, Samsung Health, Fitbit, smartwatches and food apps write to.
// [record type, app field, read fn(result) -> number]
const kcal = (r) => r?.inKilocalories;
const g = (r) => r?.inGrams;
const TYPES = [
  ['ActiveCaloriesBurned', 'a', (x) => kcal(x.ACTIVE_CALORIES_TOTAL)],
  ['BasalMetabolicRate', 'r', (x) => kcal(x.BASAL_CALORIES_TOTAL)],
  ['TotalCaloriesBurned', 't', (x) => kcal(x.ENERGY_TOTAL)],
  ['Nutrition', 'n', (x) => x],
  ['Weight', 'm', (x) => x.WEIGHT_AVG?.inKilograms],
];
const PERMS = [...TYPES.map((t) => t[0]), 'ExerciseSession'].map((recordType) => ({ accessType: 'read', recordType }));
const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

let asked = false;
async function granted() {
  const status = await getSdkStatus();
  if (status !== SdkAvailabilityStatus.SDK_AVAILABLE) {
    throw new Error(status === SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED
      ? 'Онови Health Connect у Google Play / Update Health Connect in Google Play'
      : 'Health Connect недоступний / Health Connect is not available');
  }
  await initialize();
  let have = (await getGrantedPermissions()).map((p) => p.recordType);
  if (!asked && PERMS.some((p) => !have.includes(p.recordType))) {
    asked = true; // ask once per app launch, not on every refresh
    have = (await requestPermission(PERMS)).map((p) => p.recordType);
  }
  return new Set(have);
}

export async function readHealth() {
  const ok = await granted();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 97);
  const timeRangeFilter = { operator: 'between', startTime: start.toISOString(), endTime: now.toISOString() };
  const days = {};
  const day = (k) => (days[k] ||= {});
  const raw = {};
  for (const [type, field, pick] of TYPES) {
    if (!ok.has(type)) continue;
    let rows = [];
    try {
      rows = await aggregateGroupByPeriod({ recordType: type, timeRangeFilter, timeRangeSlicer: { period: 'DAYS', length: 1 } });
    } catch { continue; }
    for (const row of rows) {
      const k = String(row.startTime).slice(0, 10);
      const v = pick(row.result || {});
      if (field === 'n') {
        const e = kcal(v.ENERGY_TOTAL);
        if (!e) continue;
        Object.assign(day(k), {
          e: Math.round(e),
          p: Math.round(g(v.PROTEIN_TOTAL) || 0),
          f: Math.round(g(v.TOTAL_FAT_TOTAL) || 0),
          c: Math.round(g(v.TOTAL_CARBOHYDRATE_TOTAL) || 0),
          k: Math.round(g(v.DIETARY_FIBER_TOTAL) || 0),
        });
      } else if (v) {
        (raw[k] ||= {})[field] = v;
      }
    }
  }
  for (const [k, v] of Object.entries(raw)) {
    const d = day(k);
    if (v.r) d.r = Math.round(v.r);
    // Many apps (Samsung Health, Fitbit) write only total burned energy: active = total - resting.
    if (v.a) d.a = Math.round(v.a);
    else if (v.t && v.r && v.t > v.r) d.a = Math.round(v.t - v.r);
    if (v.m) d.m = Math.round(v.m * 10) / 10;
  }
  if (ok.has('ExerciseSession')) {
    try {
      let pageToken;
      do {
        const res = await readRecords('ExerciseSession', { timeRangeFilter, pageSize: 1000, pageToken });
        for (const w of res.records || []) { const d = day(key(new Date(w.startTime))); d.w = (d.w || 0) + 1; }
        pageToken = res.pageToken;
      } while (pageToken);
    } catch {}
  }
  return days;
}

// Health Connect has no live observer like HealthKit; App.js already refreshes every minute.
export function watchHealth() {
  return () => {};
}

export function openHealth() {
  try { openHealthConnectSettings(); } catch {}
}
