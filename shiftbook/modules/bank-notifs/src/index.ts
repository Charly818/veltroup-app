import { requireOptionalNativeModule } from 'expo-modules-core';

type Native = {
  isEnabled(): boolean; openSettings(): void; getPending(): string; remove(ids: string[]): void;
  getAllApps(): boolean; setAllApps(v: boolean): void; widgetCount(name: string): number;
};
export type BankNotif = { id: string; app: string; title: string; text: string; ts: number; known?: boolean };
const N = requireOptionalNativeModule<Native>('BankNotifs');

export const available = () => !!N;
export const isEnabled = () => { try { return !!N?.isEnabled(); } catch { return false; } };
/** How many widgets with this name are on the home screen. */
export const widgetCount = (name: string) => { try { return N?.widgetCount(name) ?? 0; } catch { return 0; } };
export const openSettings = () => { try { N?.openSettings(); } catch {} };
export const getPending = (): BankNotif[] => { try { return N ? JSON.parse(N.getPending()) : []; } catch { return []; } };
export const remove = (ids: string[]) => { try { if (ids.length) N?.remove(ids); } catch {} };
export const getAllApps = () => { try { return !!N?.getAllApps(); } catch { return false; } };
export const setAllApps = (v: boolean) => { try { N?.setAllApps(v); } catch {} };
