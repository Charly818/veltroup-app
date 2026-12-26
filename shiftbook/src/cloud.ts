// Web-only: when running as a Claude artifact, keep a copy of the data in the artifact's private db.
type Snap = { exists: boolean; data: () => any };
type Db = { doc: (p: string) => { get: () => Promise<Snap>; set: (v: any) => Promise<void> } };
let ref: ReturnType<Db['doc']> | null = null;
let timer: any = null;
let pending: any = null;

export async function cloudInit(): Promise<any | null> {
  const c = (globalThis as any).claude;
  if (!c?.use) return null;
  try {
    const [db, user] = await Promise.all([c.use('db'), c.use('user')]);
    if (!db || !user) return null;
    const id = await user.id();
    if (!id) return null;
    ref = (db as Db).doc(`data/users/${id}/shiftbook`);
    const snap = await ref.get();
    return snap.exists ? JSON.parse(snap.data().json) : null;
  } catch { ref = null; return null; }
}

export function cloudSave(data: any) {
  if (!ref) return;
  pending = data;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const v = pending; pending = null;
    ref!.set({ json: JSON.stringify(v), savedAt: v.savedAt }).catch(() => {});
  }, 800);
}

export async function cloudDownload(filename: string, text: string): Promise<boolean> {
  const c = (globalThis as any).claude;
  if (!c?.use) return false;
  try {
    const d = await c.use('downloads');
    if (!d) return false;
    await d.save({ filename, data: new Blob([text], { type: 'text/csv' }) });
    return true;
  } catch { return false; }
}
