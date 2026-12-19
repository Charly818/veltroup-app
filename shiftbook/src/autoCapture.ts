// Automatic payment capture.
// iOS: Shortcuts "Wallet / Transaction" automation runs the "Add Expense" App Intent (app-intents/*.swift),
// which queues the payment natively; here we file the queue into the journal. Android: see notifications.android.ts.
import * as AppIntents from 'expo-app-intents';
import { Platform } from 'react-native';
import { parsePaymentText } from './bankParse';
import { importIncoming, Incoming } from './store';

export const appIntentsAvailable = () => Platform.OS === 'ios' && AppIntents.isAvailable();

let lastImported = 0;
const listeners = new Set<(n: number) => void>();
export const onImported = (f: (n: number) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
export const lastImportCount = () => lastImported;

export function useAutoCapture() {
  AppIntents.useAppIntents(async pending => {
    const list: Incoming[] = [];
    const done: string[] = [];
    for (const inv of pending) {
      if (inv.name !== 'addExpense' && inv.name !== 'addIncome') { done.push(inv.id); continue; }
      const p = inv.params as Record<string, unknown>;
      const raw = typeof p.text === 'string' ? p.text : typeof p.amount === 'number' ? String(p.amount) : typeof p.amount === 'string' ? p.amount : '';
      const parsed = parsePaymentText(raw);
      if (parsed && parsed.amount > 0) {
        const given = typeof p.merchant === 'string' ? p.merchant.trim() : '';
        list.push({
          id: inv.id, amount: parsed.amount, merchant: given || parsed.merchant,
          card: typeof p.card === 'string' ? p.card : undefined,
          ts: typeof p.ts === 'number' ? p.ts : inv.createdAt || Date.now(),
          // a refund in a Wallet notification counts as income even when it came through "Add Expense"
          kind: inv.name === 'addIncome' || parsed.kind === 'inc' ? 'inc' : 'exp', source: 'applepay',
        });
      }
      done.push(inv.id);
    }
    // the journal keeps processed ids, so a replay after a crash between these two steps adds nothing
    const n = importIncoming(list);
    if (n) { lastImported = n; listeners.forEach(f => f(n)); }
    for (const id of done) await AppIntents.removePendingInvocationAsync(id).catch(() => {});
  });
}

// ---- Android: payment notifications from banking apps (modules/bank-notifs) ----
import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as BankNotifs from '../modules/bank-notifs/src';
import { parseBankNotification } from './bankParse';

export function importBankNotifications(): number {
  if (Platform.OS !== 'android' || !BankNotifs.available()) return 0;
  const pending = BankNotifs.getPending();
  if (!pending.length) return 0;
  const list: Incoming[] = [];
  for (const n of pending) {
    const p = parseBankNotification(n.title || '', n.text || '');
    if (p) list.push({ id: n.id, amount: p.amount, merchant: p.merchant, ts: n.ts || Date.now(), kind: p.kind, source: 'notif' });
  }
  const added = importIncoming(list);
  BankNotifs.remove(pending.map(n => n.id));
  if (added) { lastImported = added; listeners.forEach(f => f(added)); }
  return added;
}

export function useBankNotifications() {
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    importBankNotifications();
    const sub = AppState.addEventListener('change', s => { if (s === 'active') importBankNotifications(); });
    return () => sub.remove();
  }, []);
}
export { BankNotifs };
