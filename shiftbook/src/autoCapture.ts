// Automatic payment capture.
// iOS: Shortcuts "Wallet / Transaction" automation runs the "Add Expense" App Intent (app-intents/*.swift),
// which queues the payment natively; here we file the queue into the journal. Android: see notifications.android.ts.
import * as AppIntents from 'expo-app-intents';
import { Platform } from 'react-native';
import { parsePaymentText } from './bankParse';
import { convert, homeCode } from './fx';
import { automationOpen, useAutomation } from './pro';
import { getState, importIncoming, Incoming } from './store';

const RETRY_MS = 2 * 86400e3;
/** Foreign-currency payment → app currency at the NBU rate of its day. null = no rate yet (offline), try again later. */
async function localize(x: Incoming, cur: string | undefined, queuedAt: number): Promise<Incoming | null> {
  const home = homeCode(getState().settings.currency);
  if (!cur || cur === home) return x;
  const orig = x.origCur ? { origAmount: x.origAmount, origCur: x.origCur } : { origAmount: x.amount, origCur: cur };
  const old = Date.now() - queuedAt > RETRY_MS;
  const v = await convert(x.amount, cur, home, x.ts, old);
  if (v == null) return old ? { ...x, ...orig } : null;
  return { ...x, amount: v, ...(orig.origCur === home ? { origAmount: undefined, origCur: undefined } : orig) };
}

export const appIntentsAvailable = () => Platform.OS === 'ios' && AppIntents.isAvailable();

let lastImported = 0;
const listeners = new Set<(n: number) => void>();
export const onImported = (f: (n: number) => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
/** Payments filed while the Money tab was closed; read once, so the message doesn't come back on every visit. */
export const takeImportCount = () => { const n = lastImported; lastImported = 0; return n; };
function announce(n: number) {
  if (!n) return;
  if (listeners.size) listeners.forEach(f => f(n)); else lastImported += n;
}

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
        const ts = typeof p.ts === 'number' ? p.ts : inv.createdAt || Date.now();
        const x = await localize({
          id: inv.id, amount: parsed.amount, merchant: given || parsed.merchant,
          card: typeof p.card === 'string' ? p.card : undefined, ts,
          // a refund in a Wallet notification counts as income even when it came through "Add Expense"
          kind: inv.name === 'addIncome' || parsed.kind === 'inc' ? 'inc' : 'exp', source: 'applepay',
          origAmount: parsed.origAmount, origCur: parsed.origCur,
        }, parsed.cur, inv.createdAt || ts);
        // no exchange rate yet (offline): leave it queued, it is filed on the next app open
        if (!x) continue;
        list.push(x);
      }
      done.push(inv.id);
    }
    // the journal keeps processed ids, so a replay after a crash between these two steps adds nothing
    announce(importIncoming(list));
    for (const id of done) await AppIntents.removePendingInvocationAsync(id).catch(() => {});
  });
}

// ---- Android: payment notifications from banking apps (modules/bank-notifs) ----
import { useEffect } from 'react';
import { AppState } from 'react-native';
import * as BankNotifs from '../modules/bank-notifs/src';
import { bankName, isPaymentNotice, parseBankNotification } from './bankParse';

export async function importBankNotifications(): Promise<number> {
  // without Pro the queue stays where it is and is filed once Pro is on
  if (Platform.OS !== 'android' || !BankNotifs.available() || !automationOpen()) return 0;
  const pending = BankNotifs.getPending();
  if (!pending.length) return 0;
  const list: Incoming[] = [];
  const handled: string[] = [];
  for (const n of pending) {
    const p = isPaymentNotice(n.title || '', n.text || '', n.app, n.known !== false) ? parseBankNotification(n.title || '', n.text || '') : null;
    if (p) {
      const ts = n.ts || Date.now();
      const x = await localize({ id: n.id, amount: p.amount, merchant: p.merchant, note: p.merchant ? '' : bankName(n.app, n.title || ''), ts, kind: p.kind, source: 'notif', origAmount: p.origAmount, origCur: p.origCur }, p.cur, ts);
      if (!x) continue; // no exchange rate yet: keep it queued
      list.push(x);
    }
    handled.push(n.id);
  }
  const added = importIncoming(list);
  BankNotifs.remove(handled);
  announce(added);
  return added;
}

export function useBankNotifications() {
  const open = useAutomation();
  useEffect(() => {
    if (Platform.OS !== 'android' || !open) return;
    importBankNotifications().catch(() => {});
    const sub = AppState.addEventListener('change', s => { if (s === 'active') importBankNotifications().catch(() => {}); });
    return () => sub.remove();
  }, [open]);
}
export { BankNotifs };
