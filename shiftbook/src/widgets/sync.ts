// Pushes the current month's money figures to the home screen widget (iOS + Android) when data changes.
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { addMonths, calcAll, fmtMoney, startOfMonth, totals } from '../model';
import { useAutomation } from '../pro';
import { useStore, useT } from '../store';
import MoneyWidget from './MoneyWidget';

export function useWidgetSync() {
  const { loaded, txns, shifts, rates, settings } = useStore();
  const t = useT();
  const open = useAutomation();
  // the app can stay in memory past midnight on the 1st: refresh the month when it comes back
  const [month, setMonth] = useState(() => startOfMonth(Date.now()));
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active') setMonth(startOfMonth(Date.now())); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!loaded || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    const id = setTimeout(() => {
      try {
        if (!open) {
          // no figures behind the lock
          MoneyWidget.updateSnapshot({
            title: 'Shiftbook', month: '', left: '', leftNeg: false, leftLabel: '', spentLabel: '', spent: '', incomeLabel: '', income: '',
            budget: -1, budgetText: '', empty: true, lock: t.proOpen,
          });
          return;
        }
        const from = startOfMonth(Date.now()), to = addMonths(from, 1);
        const month = txns.filter(x => x.ts >= from && x.ts < to);
        const spent = month.filter(x => x.kind === 'exp').reduce((a, x) => a + x.amount, 0);
        const other = month.filter(x => x.kind === 'inc').reduce((a, x) => a + x.amount, 0);
        const pay = settings.moneyShifts ? totals(shifts, calcAll(shifts, rates, settings), from, to).pay : 0;
        const income = pay + other, left = income - spent, cur = settings.currency, b = settings.budget;
        const bl = b - spent;
        MoneyWidget.updateSnapshot({
          title: 'Shiftbook', month: t.months[new Date(from).getMonth()],
          left: fmtMoney(left, cur, true), leftNeg: left < 0, leftLabel: t.balanceLeft,
          spentLabel: t.spent, spent: fmtMoney(spent, cur, true), incomeLabel: t.income, income: fmtMoney(income, cur, true),
          budget: b > 0 ? spent / b : -1,
          budgetText: b > 0 ? (bl >= 0 ? `${t.budgetLeft} ${fmtMoney(bl, cur, true)} / ${fmtMoney(b, cur, true)}` : `${t.budgetOver} ${fmtMoney(-bl, cur, true)}`) : '',
          empty: !month.length && !pay, lock: '',
        });
      } catch {}
    }, 800);
    return () => clearTimeout(id);
  }, [loaded, txns, shifts, rates, settings, t, month, open]);
}
