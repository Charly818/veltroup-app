// iOS / web: no ads and nothing to buy yet, so automation is open to everyone. Android implementation is index.android.ts.
import type { ReactNode } from 'react';
export const MONETIZED = false;
export const usePro = () => true;
export const isPro = () => true;
export async function loadPro() {}
export function initMonetization() {}
export function adPause() {}
export function openPaywall() {}
export function toggleTestPro() {}
export function AdBanner(_: { onHeight?: (h: number) => void }): ReactNode { return null; }
export function PaywallHost(): ReactNode { return null; }
