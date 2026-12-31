/**
 * Full-screen (interstitial) video ad without a reward, shown only at natural pauses.
 * Pure logic, no imports, so it can be tested in Node. The same file lives in all three apps:
 * videoAd.ts, shiftbook/src/monetize/videoAd.ts, velotrek/src/videoAd.ts (tests/video-ad.test.mjs keeps them equal).
 */
export const VIDEO_AD_GAP_MS = 4 * 60_000; // at most one ad per 4 minutes, also across restarts
const PAUSE_DELAY_MS = 600; // let the sheet that was just closed slide away first
const STALE_MS = 55 * 60_000; // Google drops a loaded interstitial after an hour
const RETRY_MS = 60_000; // no fill or no network

export type FullScreenAd = {
  addAdEventListener(type: any, cb: (payload?: any) => void): () => void;
  load(): void;
  show(): Promise<void>;
};
type Deps = {
  /** Makes a new ad object; null while this build has no ad unit. */
  create: () => FullScreenAd | null;
  /** No purchase, nothing being recorded, the app is on screen. Asked again right before showing. */
  allowed: () => boolean;
  /** Time of the last shown ad, kept between launches. */
  readLast: () => Promise<string | null>;
  writeLast: (v: string) => Promise<void>;
};

export function makeVideoAd(d: Deps) {
  let ad: FullScreenAd | null = null;
  let loadedAt = 0; // 0 = not loaded
  let last: number | null = null; // null = not read from storage yet
  let started = false;
  let busy = false; // waiting to show, or on screen
  let retry: ReturnType<typeof setTimeout> | undefined;
  let off: (() => void)[] = [];

  function load() {
    clearTimeout(retry);
    off.forEach(f => f());
    off = [];
    loadedAt = 0;
    const mine = d.create();
    ad = mine;
    if (!mine) return;
    const on = (type: string, cb: () => void) => off.push(mine.addAdEventListener(type, () => { if (ad === mine) cb(); }));
    on('loaded', () => { loadedAt = Date.now(); });
    on('opened', () => { last = Date.now(); d.writeLast(String(last)).catch(() => {}); });
    on('closed', () => { busy = false; load(); });
    on('error', () => { busy = false; loadedAt = 0; clearTimeout(retry); retry = setTimeout(load, RETRY_MS); });
    mine.load();
  }

  return {
    /** Call once the ads SDK is ready. Loads the first ad ahead of time. */
    async start() {
      if (started) return;
      started = true;
      const v = Number(await d.readLast().catch(() => null)) || 0;
      last = v > Date.now() ? 0 : v; // the phone's clock was moved back
      load();
    },
    /** Call at a natural pause. Shows the ad only if it is due, already loaded and allowed; otherwise does nothing. */
    pause() {
      if (!started || busy || last === null || !loadedAt || !d.allowed()) return;
      const now = Date.now();
      if (now - last < VIDEO_AD_GAP_MS) return;
      if (now - loadedAt > STALE_MS) { load(); return; }
      busy = true;
      setTimeout(() => {
        if (!ad || !loadedAt || !d.allowed()) { busy = false; return; }
        try { ad.show().catch(() => { busy = false; }); } catch { busy = false; }
      }, PAUSE_DELAY_MS);
    },
  };
}
