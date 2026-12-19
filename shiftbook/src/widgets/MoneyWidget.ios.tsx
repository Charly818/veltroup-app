import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

export type MoneyWidgetProps = {
  title: string; month: string; left: string; leftNeg: boolean; leftLabel: string;
  spentLabel: string; spent: string; incomeLabel: string; income: string;
  budget: number; budgetText: string; empty: boolean;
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
  return (
    <VStack alignment="leading" spacing={small ? 4 : 6}
      modifiers={[containerBackground(bg, 'widget'), frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), widgetURL('shiftbook://money')]}>
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(amber)]}>{p.title}</Text>
        <Spacer />
        <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(muted)]}>{p.month}</Text>
      </HStack>
      <Spacer />
      <Text modifiers={[font({ size: 12, weight: 'medium' }), foregroundStyle(muted)]}>{p.leftLabel}</Text>
      <Text modifiers={[font({ size: small ? 24 : 30, weight: 'heavy', design: 'rounded' }), foregroundStyle(p.leftNeg ? red : green), lineLimit(1), minimumScaleFactor(0.5)]}>{p.left}</Text>
      {small ? (
        <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#F4F5F7'), lineLimit(1), minimumScaleFactor(0.6)]}>{`${p.spentLabel} ${p.spent}`}</Text>
      ) : (
        <HStack spacing={14}>
          <VStack alignment="leading" spacing={1}>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(muted)]}>{p.incomeLabel}</Text>
            <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle(green), lineLimit(1), minimumScaleFactor(0.6)]}>{p.income}</Text>
          </VStack>
          <VStack alignment="leading" spacing={1}>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(muted)]}>{p.spentLabel}</Text>
            <Text modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle('#F4F5F7'), lineLimit(1), minimumScaleFactor(0.6)]}>{p.spent}</Text>
          </VStack>
          <Spacer />
        </HStack>
      )}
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
  title: 'Shiftbook', month: '', left: '—', leftNeg: false, leftLabel: '', spentLabel: '', spent: '', incomeLabel: '', income: '', budget: -1, budgetText: '', empty: true,
});
