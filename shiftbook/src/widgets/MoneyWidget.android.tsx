import { Column, LinearProgressIndicator, Row, Spacer, Text } from '@expo/ui/jetpack-compose';
import { background, cornerRadius, fillMaxSize, fillMaxWidth, height, openURL, paddingAll, width } from '@expo/ui/jetpack-compose/modifiers';
import { createWidget } from 'expo-widgets';

export type MoneyWidgetProps = {
  title: string; month: string; left: string; leftNeg: boolean; leftLabel: string;
  spentLabel: string; spent: string; incomeLabel: string; income: string;
  budget: number; budgetText: string; empty: boolean;
  /** not empty = the widget needs Pro: the button text */
  lock: string;
};

// Runs in the widget runtime (Glance): no imports from the app, no hooks, constants inline.
const MoneyWidget = (p: MoneyWidgetProps) => {
  'widget';
  const bg = '#0B0C10';
  const muted = '#8B90A0';
  const green = '#3DDC97';
  const red = '#FF5A6A';
  const amber = '#FFB547';
  const white = '#F4F5F7';
  if (p.lock) {
    return (
      <Column horizontalAlignment="center" verticalArrangement="center"
        modifiers={[fillMaxSize(), background(bg), cornerRadius(24), paddingAll(12), openURL('shiftbook://pro')]}>
        <Text color={white} maxLines={1} style={{ fontSize: 17, fontWeight: '800', textAlign: 'center' }}>Shiftbook Pro</Text>
        <Spacer modifiers={[height(6)]} />
        <Text color={amber} maxLines={1} style={{ fontSize: 13, fontWeight: '700', textAlign: 'center' }}>{p.lock}</Text>
      </Column>
    );
  }
  return (
    <Column horizontalAlignment="center" verticalArrangement="center"
      modifiers={[fillMaxSize(), background(bg), cornerRadius(24), paddingAll(12), openURL('shiftbook://money')]}>
      <Text color={muted} maxLines={1} style={{ fontSize: 13, fontWeight: '600', textAlign: 'center' }}>{p.month}</Text>
      <Spacer modifiers={[height(4)]} />
      <Text color={p.leftNeg ? red : green} maxLines={1} style={{ fontSize: 30, fontWeight: '800', textAlign: 'center' }}>{p.left}</Text>
      <Text color={muted} maxLines={1} style={{ fontSize: 12, fontWeight: '500', textAlign: 'center' }}>{p.leftLabel}</Text>
      <Spacer modifiers={[height(6)]} />
      <Row horizontalArrangement="center" verticalAlignment="center">
        <Text color={green} maxLines={1} style={{ fontSize: 13, fontWeight: '700' }}>{`+${p.income}`}</Text>
        <Spacer modifiers={[width(10)]} />
        <Text color={white} maxLines={1} style={{ fontSize: 13, fontWeight: '700' }}>{`−${p.spent}`}</Text>
      </Row>
      {p.budget >= 0 ? (
        <Column horizontalAlignment="center" modifiers={[fillMaxWidth()]}>
          <Spacer modifiers={[height(6)]} />
          <LinearProgressIndicator progress={p.budget > 1 ? 1 : p.budget} color={p.budget > 1 ? red : p.budget > 0.85 ? amber : green} trackColor="#22252E" modifiers={[fillMaxWidth()]} />
          <Text color={muted} maxLines={1} style={{ fontSize: 11, textAlign: 'center' }}>{p.budgetText}</Text>
        </Column>
      ) : null}
    </Column>
  );
};

export default createWidget<MoneyWidgetProps>('MoneyWidget', MoneyWidget as any, {
  title: 'Shiftbook', month: '', left: '—', leftNeg: false, leftLabel: '', spentLabel: '', spent: '', incomeLabel: '', income: '', budget: -1, budgetText: '', empty: true, lock: '',
});
