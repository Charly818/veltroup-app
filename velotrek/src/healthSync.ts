/** Коли й що писати в «Здоров'я» / Health Connect; самі записи роблять health.ts і health.android.ts. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { access, Access, askAccess, otherWorkouts, removeRide, writeRide } from './health';
import { recordedElsewhere, HealthRide } from './rideHealth';
import { listRides, loadSettings } from './storage';

/** saved: ми записали; other: цю поїздку вже записала інша програма; error: не вийшло, спробуємо ще. */
export type HealthMark = 'saved' | 'other' | 'error';
const MARKS = 'health:rides';
const ASKED = 'health:asked';
const RECENT = 3 * 86400000;

let marks: Record<string, HealthMark> = {};
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const loaded = AsyncStorage.getItem(MARKS)
  .then(raw => { if (raw) { marks = JSON.parse(raw); listeners.forEach(l => l()); } })
  .catch(() => {});

export const useHealthMark = (id: string) => useSyncExternalStore(subscribe, () => marks[id]);

async function mark(id: string, m: HealthMark | null) {
  const { [id]: _, ...rest } = marks;
  marks = m ? { ...rest, [id]: m } : rest;
  listeners.forEach(l => l());
  await AsyncStorage.setItem(MARKS, JSON.stringify(marks));
}

// Усе йде по черзі, щоб перевірка дублів і запис однієї поїздки не перетнулися.
let queue: Promise<unknown> = loaded;
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const p = queue.then(job);
  queue = p.catch(() => {});
  return p;
}

const span = (r: HealthRide) => ({ start: r.startedAt, end: r.endedAt });

async function write(r: HealthRide) {
  if (marks[r.id] === 'saved') return;
  try {
    if (recordedElsewhere(span(r), await otherWorkouts(r.startedAt, r.endedAt))) return await mark(r.id, 'other');
    await writeRide(r, (await loadSettings()).weight);
    await mark(r.id, 'saved');
  } catch (e) {
    await mark(r.id, 'error');
    throw e;
  }
}

/**
 * Автоматичний запис щойно завершеної поїздки. Підсумок уже відкритий і на дозвіл не чекає:
 * система може показувати своє вікно із запізненням. Самі питаємо лише раз, далі тільки з кнопки чи налаштувань.
 */
export async function saveToHealth(r: HealthRide) {
  try {
    let a = await access();
    if (a === 'denied' && !(await AsyncStorage.getItem(ASKED))) {
      await new Promise(done => setTimeout(done, 1500)); // вікно підсумку має встигнути відкритися
      a = await askAccess(); // якщо вікно не відкрилося (помилка), спитаємо після наступної поїздки
      await AsyncStorage.setItem(ASKED, '1');
    }
    if (a === 'ok') await enqueue(() => write(r));
  } catch {}
}

/** Кнопка в поїздці: працює і для старих поїздок. */
export async function syncByHand(r: HealthRide): Promise<Access> {
  await AsyncStorage.setItem(ASKED, '1');
  const a = await askAccess();
  if (a === 'ok') await enqueue(() => write(r));
  return a;
}

/** Поїздку видалили у Velotrek: прибираємо й наш запис. */
export const forgetRide = (id: string) => enqueue(async () => {
  if (!marks[id]) return;
  if (marks[id] !== 'other') await removeRide(id);
  await mark(id, null);
});

/**
 * Під час запуску: повторюємо невдалі записи й прибираємо свій, якщо згодом з'явився чужий
 * (годинник часто передає тренування на телефон пізніше, ніж закінчилася поїздка).
 */
export const tidyHealth = () => enqueue(async () => {
  const recent = (await listRides()).filter(r => marks[r.id] && marks[r.id] !== 'other' && Date.now() - r.endedAt < RECENT);
  if (!recent.length || !(await loadSettings()).health || (await access()) !== 'ok') return;
  for (const r of recent) {
    if (marks[r.id] === 'error') await write(r);
    else if (recordedElsewhere(span(r), await otherWorkouts(r.startedAt, r.endedAt))) {
      await removeRide(r.id);
      await mark(r.id, 'other');
    }
  }
}).catch(() => {});
