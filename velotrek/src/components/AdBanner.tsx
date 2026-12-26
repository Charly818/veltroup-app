import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { AD_UNIT_BANNER_ANDROID, AD_UNIT_BANNER_IOS, useAds } from '../ads';
import { useAdFree } from '../premium';
import { C } from '../theme';
import { Paywall } from './Paywall';

/**
 * Банер унизу екрана + кнопка «Прибрати рекламу».
 * Нічого не показує, якщо є підписка або реклама ще не готова / не завантажилась.
 * НЕ використовувати на екрані їзди.
 */
export function AdBanner({ onHeight }: { onHeight?: (h: number) => void }) {
  const adFree = useAdFree();
  const { ready, personalized } = useAds();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [paywall, setPaywall] = useState(false);

  const show = !adFree && ready && !failed;
  const closePaywall = useCallback(() => setPaywall(false), []);

  // скидаємо відступ, коли банер зник (напр. після покупки)
  useEffect(() => { if (!show || !loaded) onHeight?.(0); }, [show, loaded, onHeight]);

  return (
    <>
      {show && (
        <View style={[styles.wrap, !loaded && styles.hidden]}
          onLayout={e => onHeight?.(loaded ? e.nativeEvent.layout.height : 0)}>
          <BannerAd
            unitId={Platform.OS === 'ios' ? AD_UNIT_BANNER_IOS : AD_UNIT_BANNER_ANDROID}
            size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
            requestOptions={{ requestNonPersonalizedAdsOnly: !personalized }}
            onAdLoaded={() => setLoaded(true)}
            onAdFailedToLoad={() => setFailed(true)}
          />
          {loaded && (
            <Pressable onPress={() => setPaywall(true)} hitSlop={6} style={styles.btn}>
              <Text style={styles.btnText}>Прибрати рекламу</Text>
            </Pressable>
          )}
        </View>
      )}
      <Paywall visible={paywall} onClose={closePaywall} />
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', backgroundColor: C.bg, paddingTop: 6 },
  hidden: { height: 1, opacity: 0, overflow: 'hidden' },
  btn: { paddingVertical: 6 },
  btnText: { color: C.muted, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
});
