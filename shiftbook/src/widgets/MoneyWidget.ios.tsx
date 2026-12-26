import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

export type MoneyWidgetProps = {
  title: string; month: string; left: string; leftNeg: boolean; leftLabel: string;
  spentLabel: string; spent: string; incomeLabel: string; income: string;
  budget: number; budgetText: string; empty: boolean;
  /** not empty = the widget needs Pro: the button text */
  lock: string;
};

// Runs in the widget runtime: no imports from the app, no hooks, constants inline.
const MoneyWidget = (p: MoneyWidgetProps, env: { widgetFamily?: string }) => {
  'widget';
  const bg = '#0B0C10';
  const muted = '#8B90A0';
  const green = '#3DDC97';
  const red = '#FF5A6A';
  const amber = '#FFB547';
  const small = env.widgetFamily === 'systemSmall';
  if (small) {
    return (
      <VStack alignment="center" spacing={4}
        modifiers={[containerBackground(bg, 'widget'), frame({ maxWidth: 10000, maxHeight: 10000 }), widgetURL('shiftbook://money')]}>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted)]}>{p.month}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 34, weight: 'heavy', design: 'rounded' }), foregroundStyle(p.leftNeg ? red : green), lineLimit(1), minimumScaleFactor(0.4)]}>{p.left}</Text>
        <Text modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle(muted), lineLimit(1)]}>{p.leftLabel}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#F4F5F7'), lineLimit(1), minimumScaleFactor(0.6)]}>{`${p.spentLabel} ${p.spent}`}</Text>
      </VStack>
    );
  }
  return (
    <VStack alignment="leading" spacing={6}
      modifiers={[containerBackground(bg, 'widget'), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), widgetURL('shiftbook://money')]}>
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(muted)]}>{p.month}</Text>
      <Spacer />
      <HStack alignment="bottom" spacing={14}>
        <VStack alignment="leading" spacing={0}>
          <Text modifiers={[font({ size: 34, weight: 'heavy', design: 'rounded' }), foregroundStyle(p.leftNeg ? red : green), lineLimit(1), minimumScaleFactor(0.5)]}>{p.left}</Text>
          <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(muted)]}>{p.leftLabel}</Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={4}>
          <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(green), lineLimit(1), minimumScaleFactor(0.6)]}>{`+${p.income}`}</Text>
          <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle('#F4F5F7'), lineLimit(1), minimumScaleFactor(0.6)]}>{`−${p.spent}`}</Text>
        </VStack>
      </HStack>
      {p.budget >= 0 ? (
        <VStack alignment="leading" spacing={3}>
          <ProgressView value={p.budget > 1 ? 1 : p.budget} modifiers={[tint(p.budget > 1 ? red : p.budget > 0.85 ? amber : green)]} />
          <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(muted), lineLimit(1), minimumScaleFactor(0.6)]}>{p.budgetText}</Text>
        </VStack>
      ) : null}
    </VStack>
  );
};

export default createWidget<MoneyWidgetProps>('MoneyWidget', MoneyWidget as any, {
  title: 'Shiftbook', month: '', left: '—', leftNeg: false, leftLabel: '', spentLabel: '', spent: '', incomeLabel: '', income: '', budget: -1, budgetText: '', empty: true, lock: '',
});
