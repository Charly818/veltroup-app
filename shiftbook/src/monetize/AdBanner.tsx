import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { useT } from '../store';
import { C } from '../theme';
import { AD_UNIT_BANNER_ANDROID } from './config';
import { Paywall } from './Paywall';
import { useAdFree, useAdsReady } from './premium';

/** Banner + "Remove ads" link. Renders nothing with an active subscription or when no ad loaded. */
export function AdBanner({ onHeight }: { onHeight?: (h: number) => void }) {
  const t = useT();
  const adFree = useAdFree();
  const ready = useAdsReady();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [paywall, setPaywall] = useState(false);
  const show = !adFree && ready && !failed;
  const closePaywall = useCallback(() => setPaywall(false), []);
  useEffect(() => { if (!show || !loaded) onHeight?.(0); }, [show, loaded, onHeight]);

  return (
    <>
      {show && (
        <View style={[st.wrap, !loaded && st.hidden]} onLayout={e => onHeight?.(loaded ? e.nativeEvent.layout.height : 0)}>
          <BannerAd unitId={AD_UNIT_BANNER_ANDROID} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
            requestOptions={{ requestNonPersonalizedAdsOnly: true }}
            onAdLoaded={() => setLoaded(true)} onAdFailedToLoad={() => setFailed(true)} />
          {loaded && (
            <Pressable onPress={() => setPaywall(true)} hitSlop={6} style={st.btn}>
              <Text style={st.btnText}>{t.removeAds}</Text>
            </Pressable>
          )}
        </View>
      )}
      <Paywall visible={paywall} onClose={closePaywall} />
    </>
  );
}

const st = StyleSheet.create({
  wrap: { alignItems: 'center', backgroundColor: C.bg, paddingTop: 4 },
  hidden: { height: 1, opacity: 0, overflow: 'hidden' },
  btn: { paddingVertical: 4 },
  btnText: { color: C.muted, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
});
