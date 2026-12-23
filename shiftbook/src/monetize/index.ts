// iOS / web: no ads, no subscription. Android implementation is index.android.ts.
import type { ReactNode } from 'react';
export const MONETIZED = false;
export const useAdFree = () => true;
export function initMonetization() {}
export function adPause() {}
export function AdBanner(_: { onHeight?: (h: number) => void }): ReactNode { return null; }
export function Paywall(_: { visible: boolean; onClose: () => void }): ReactNode { return null; }
