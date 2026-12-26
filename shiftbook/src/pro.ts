// Who can use automation (payment capture, statement import, widget): Pro, and everyone who used it before Pro existed.
import { isPro, usePro } from './monetize';
import { getState, useStore } from './store';

export const automationOpen = () => isPro() || !!getState().settings.autoFree;
export const useAutomation = () => {
  const pro = usePro();
  return !!useStore().settings.autoFree || pro;
};
