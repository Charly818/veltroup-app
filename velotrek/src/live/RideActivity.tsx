/**
 * Live Activity поїздки: екран блокування + Dynamic Island.
 * УВАГА: імпортувати цей файл лише ліниво (require у liveRide.ts), коли стартує поїздка —
 * createLiveActivity створює нативний об'єкт одразу під час імпорту.
 * Компонент з директивою 'widget' виконується в окремому середовищі віджета:
 * без хуків, без імпортів і без змінних рівня модуля — усе лише з props.
 */
import { HStack, Image, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import {
  activityBackgroundTint, font, foregroundStyle, monospacedDigit, padding,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, type LiveActivityEnvironment } from 'expo-widgets';

export type RideActivityProps = {
  speedKmh: number;
  distanceKm: number;
  /** мс: початок відліку таймера (startedAt + усі паузи) */
  timerStart: number;
  /** мс: момент паузи або 0 */
  pausedAt: number;
  paused: boolean;
};

const RideActivity = (props: RideActivityProps, env: LiveActivityEnvironment) => {
  'widget';
  const ACCENT = env.isLuminanceReduced ? '#FFFFFF' : '#C6FF3D';
  const MUTED = '#8B90A0';
  const TEXT = '#F4F5F7';
  const speed = props.paused ? '—' : props.speedKmh.toFixed(props.speedKmh < 10 ? 1 : 0);
  const dist = props.distanceKm.toFixed(2);
  const range = { lower: new Date(props.timerStart), upper: new Date(props.timerStart + 86400000) };
  const pause = props.paused && props.pausedAt ? new Date(props.pausedAt) : undefined;

  const timer = (size: number) => (
    <Text timerInterval={range} countsDown={false} pauseTime={pause}
      modifiers={[font({ size, weight: 'semibold', design: 'rounded' }), monospacedDigit(), foregroundStyle(TEXT)]} />
  );

  return {
    banner: (
      <HStack spacing={14} alignment="center"
        modifiers={[padding({ all: 16 }), activityBackgroundTint('#0A0B0D')]}>
        <VStack alignment="leading" spacing={0}>
          <Text modifiers={[font({ size: 44, weight: 'black', design: 'rounded' }), monospacedDigit(), foregroundStyle(ACCENT)]}>
            {speed}
          </Text>
          <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(MUTED)]}>
            {props.paused ? 'пауза' : 'км/год'}
          </Text>
        </VStack>
        <Spacer />
        <VStack alignment="trailing" spacing={4}>
          <Text modifiers={[font({ size: 22, weight: 'heavy', design: 'rounded' }), monospacedDigit(), foregroundStyle(TEXT)]}>
            {dist} км
          </Text>
          {timer(17)}
        </VStack>
      </HStack>
    ),
    compactLeading: (
      <HStack spacing={3}>
        <Image systemName="bicycle" color={ACCENT} size={12} />
        <Text modifiers={[font({ size: 14, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ACCENT)]}>
          {speed}
        </Text>
      </HStack>
    ),
    compactTrailing: (
      <Text modifiers={[font({ size: 14, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(TEXT)]}>
        {dist}
      </Text>
    ),
    minimal: (
      <Text modifiers={[font({ size: 13, weight: 'bold', design: 'rounded' }), monospacedDigit(), foregroundStyle(ACCENT)]}>
        {speed}
      </Text>
    ),
    expandedLeading: (
      <VStack alignment="leading" spacing={0} modifiers={[padding({ leading: 6 })]}>
        <Text modifiers={[font({ size: 34, weight: 'black', design: 'rounded' }), monospacedDigit(), foregroundStyle(ACCENT)]}>
          {speed}
        </Text>
        <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(MUTED)]}>
          {props.paused ? 'пауза' : 'км/год'}
        </Text>
      </VStack>
    ),
    expandedTrailing: (
      <VStack alignment="trailing" spacing={0} modifiers={[padding({ trailing: 6 })]}>
        <Text modifiers={[font({ size: 24, weight: 'heavy', design: 'rounded' }), monospacedDigit(), foregroundStyle(TEXT)]}>
          {dist}
        </Text>
        <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(MUTED)]}>км</Text>
      </VStack>
    ),
    expandedBottom: (
      <HStack spacing={6} modifiers={[padding({ horizontal: 6 })]}>
        <Image systemName="timer" color={MUTED} size={14} />
        {timer(16)}
        <Spacer />
        <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(MUTED)]}>Velotrek</Text>
      </HStack>
    ),
  };
};

export default createLiveActivity<RideActivityProps>('RideActivity', RideActivity);
