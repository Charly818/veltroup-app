import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { useT } from '../store';
import { C } from '../theme';
import { AD_UNIT_BANNER_ANDROID } from './config';
import { openPaywall, useAdsReady, usePro } from './premium';

/** Banner + "Remove ads" link. Renders nothing with Pro or when no ad loaded. */
export function AdBanner({ onHeight }: { onHeight?: (h: number) => void }) {
  const t = useT();
  const pro = usePro();
  const ready = useAdsReady();
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const show = !pro && ready && !failed;
  useEffect(() => { if (!show || !loaded) onHeight?.(0); }, [show, loaded, onHeight]);

  return (
    <>
      {show && (
        <View style={[st.wrap, !loaded && st.hidden]} onLayout={e => onHeight?.(loaded ? e.nativeEvent.layout.height : 0)}>
          <BannerAd unitId={AD_UNIT_BANNER_ANDROID} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
            requestOptions={{ requestNonPersonalizedAdsOnly: true }}
            onAdLoaded={() => setLoaded(true)} onAdFailedToLoad={() => setFailed(true)} />
          {loaded && (
            <Pressable onPress={() => openPaywall()} hitSlop={6} style={st.btn}>
              <Text style={st.btnText}>{t.removeAds}</Text>
            </Pressable>
          )}
        </View>
      )}
    </>
  );
}

const st = StyleSheet.create({
  wrap: { alignItems: 'center', backgroundColor: C.bg, paddingTop: 4 },
  hidden: { height: 1, opacity: 0, overflow: 'hidden' },
  btn: { paddingVertical: 4 },
  btnText: { color: C.muted, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
});
