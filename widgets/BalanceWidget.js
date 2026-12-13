import { Chart, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

// Today's calorie balance; the medium size adds the last 7 days as bars.
const BalanceWidget = (props, environment) => {
  'widget';
  const uk = props.lang === 'uk';
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const b = props.b;
  const tone = b == null ? '#8E8E93' : b < 0 ? '#5AD1A1' : b > 0 ? '#FF9F6B' : '#F2F2F7';
  const label = b == null ? (uk ? 'немає даних' : 'no data') : b < 0 ? (uk ? 'дефіцит, ккал' : 'deficit, kcal') : b > 0 ? (uk ? 'профіцит, ккал' : 'surplus, kcal') : (uk ? 'баланс, ккал' : 'balance, kcal');
  const today = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle('#8E8E93')]}>{uk ? 'Сьогодні' : 'Today'}</Text>
      <Text modifiers={[font({ size: 34, weight: 'heavy', design: 'rounded' }), foregroundStyle(tone), lineLimit(1), minimumScaleFactor(0.6)]}>{b == null ? '–' : sign(b)}</Text>
      <Text modifiers={[font({ size: 12 }), foregroundStyle('#8E8E93')]}>{label}</Text>
      <Spacer />
      <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(props.acc || '#A785E8')]}>{(uk ? 'Спожито ' : 'Eaten ') + (props.e == null ? '–' : props.e)}</Text>
      <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#5AC8FA')]}>{(uk ? 'Витрачено ' : 'Burned ') + (props.s == null ? '–' : props.s)}</Text>
    </VStack>
  );
  const bg = containerBackground('#1C1C1E', 'widget');
  if (environment.widgetFamily !== 'systemMedium') {
    return <VStack alignment="leading" modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), bg]}>{today}</VStack>;
  }
  const wk = props.wk || [];
  const dn = props.dn || [];
  const data = wk.map((v, i) => ({ x: dn[i] || String(i), y: v == null ? 0 : v, color: v == null ? '#3A3A3C' : v < 0 ? '#5AD1A1' : '#FF9F6B' }));
  return (
    <HStack spacing={14} modifiers={[bg]}>
      {today}
      <VStack alignment="leading" spacing={4}>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle('#8E8E93')]}>{uk ? '7 днів' : '7 days'}</Text>
        <Chart type="bar" data={data} showGrid={false} barStyle={{ cornerRadius: 4 }} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000 })]} />
      </VStack>
    </HStack>
  );
};

export default createWidget('BalanceWidget', BalanceWidget, { lang: 'uk', b: null, e: null, s: null, wk: [], dn: [] });
