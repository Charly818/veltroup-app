import { Chart, HStack, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor } from '@expo/ui/swift-ui/modifiers';
import { createWidget } from 'expo-widgets';

// Weight trend; the medium size adds the last 30 days of the trend line.
const WeightWidget = (props, environment) => {
  'widget';
  const uk = props.lang === 'uk';
  const kg = uk ? ' кг' : ' kg';
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1);
  const acc = props.acc || '#A785E8';
  const info = (
    <VStack alignment="leading" spacing={2}>
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle('#8E8E93')]}>{uk ? 'Вага, тренд' : 'Weight trend'}</Text>
      <Text modifiers={[font({ size: 34, weight: 'heavy', design: 'rounded' }), foregroundStyle('#F2F2F7'), lineLimit(1), minimumScaleFactor(0.6)]}>{props.wt == null ? '–' : props.wt.toFixed(1)}</Text>
      <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(acc)]}>{props.wc == null ? (uk ? 'додай вагу' : 'log your weight') : sign(props.wc) + kg + (uk ? ' за 7 дн.' : ' in 7 d')}</Text>
      <Spacer />
      {props.rate != null ? <Text modifiers={[font({ size: 12 }), foregroundStyle('#8E8E93')]}>{sign(props.rate) + kg + (uk ? '/тиж.' : '/wk')}</Text> : null}
      {props.goal != null ? <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#5AD1A1')]}>{(uk ? 'Ціль ' : 'Goal ') + props.goal.toFixed(1) + kg}</Text> : null}
    </VStack>
  );
  const bg = containerBackground('#1C1C1E', 'widget');
  const ws = props.ws || [];
  if (environment.widgetFamily !== 'systemMedium' || ws.length < 2) {
    return <VStack alignment="leading" modifiers={[frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }), bg]}>{info}</VStack>;
  }
  // Swift Charts includes zero in the axis, so plot the distance above a floor just under the lowest value.
  const lo = Math.min.apply(null, props.goal != null ? ws.concat([props.goal]) : ws);
  const hi = Math.max.apply(null, props.goal != null ? ws.concat([props.goal]) : ws);
  const floor = lo - Math.max(0.3, (hi - lo) * 0.25);
  const data = ws.map((v, i) => ({ x: i, y: v - floor }));
  return (
    <HStack spacing={14} modifiers={[bg]}>
      {info}
      <Chart type="line" data={data} lineStyle={{ width: 3, color: acc }} showGrid={false} referenceLines={props.goal != null ? [{ x: 0, y: props.goal - floor, color: '#5AD1A1' }] : []} ruleStyle={{ color: '#5AD1A1', lineWidth: 1.5, dashArray: [5, 4] }} modifiers={[frame({ maxWidth: 10000, maxHeight: 10000 })]} />
    </HStack>
  );
};

export default createWidget('WeightWidget', WeightWidget, { lang: 'uk', wt: null, wc: null, rate: null, goal: null, ws: [] });
