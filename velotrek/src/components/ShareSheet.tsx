import { Ionicons } from '@expo/vector-icons';
import { File, Paths } from 'expo-file-system';
import * as Haptics from 'expo-haptics';
import * as Sharing from 'expo-sharing';
import { useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, PixelRatio, Platform, Pressable, StyleSheet, Switch, Text, useWindowDimensions, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type Svg from 'react-native-svg';
import { Ride } from '../geo';
import { HIDE_RADIUS, routeLines } from '../shareRoute';
import { C, R } from '../theme';
import { CARD_W, cardHeight, CardFormat, ShareCard } from './ShareCard';

// iOS малює картинку в точках і множить на щільність екрана, Android одразу в пікселях.
const PX = Platform.OS === 'ios' ? PixelRatio.get() : 1;

const toPng = (svg: Svg, w: number, h: number) => new Promise<string>((resolve, reject) => {
  const late = setTimeout(() => reject(new Error('Картинка не намалювалася')), 15000);
  svg.toDataURL(b64 => {
    clearTimeout(late);
    if (b64) resolve(b64); else reject(new Error('Картинка порожня'));
  }, { width: w, height: h });
});

export function ShareSheet({ ride, visible, onClose }: { ride: Ride; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const [format, setFormat] = useState<CardFormat>('story');
  const [hideEnds, setHideEnds] = useState(true);
  const [busy, setBusy] = useState(false);
  const full = useRef<Svg>(null);

  const H = cardHeight(format);
  const width = Math.min(win.width - 48, ((win.height - insets.top - insets.bottom - 330) * CARD_W) / H);
  const empty = visible && hideEnds && !routeLines(ride.points, { x: 0, y: 0, w: 1, h: 1 }, true).length;

  async function share() {
    if (busy || !full.current) return;
    setBusy(true);
    try {
      const b64 = await toPng(full.current, CARD_W / PX, H / PX);
      const f = new File(Paths.cache, 'velotrek-ride.png');
      f.create({ overwrite: true });
      await f.write(b64, { encoding: 'base64' });
      await Sharing.shareAsync(f.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'Поїздка' });
    } catch (e) {
      Alert.alert('Не вдалося поділитися', String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: Platform.OS === 'android' ? insets.top + 12 : 18, paddingBottom: insets.bottom + 16 }]}>
        <View style={styles.head}>
          <Text style={styles.title}>Картинка поїздки</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Закрити">
            <Ionicons name="close" size={26} color={C.text} />
          </Pressable>
        </View>

        <View style={styles.preview}>
          <View style={styles.frame}><ShareCard ride={ride} format={format} hideEnds={hideEnds} width={width} /></View>
        </View>
        {/* та сама картинка в повному розмірі: на iOS у файл потрапляє саме розмір поданої в'юшки */}
        <View style={styles.offscreen} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ShareCard ref={full} ride={ride} format={format} hideEnds={hideEnds} width={CARD_W / PixelRatio.get()} />
        </View>

        <View style={styles.seg}>
          {([['story', 'Історія 9:16'], ['square', 'Квадрат']] as const).map(([key, label]) => (
            <Pressable key={key} style={[styles.segBtn, format === key && { backgroundColor: C.accent }]}
              onPress={() => { Haptics.selectionAsync(); setFormat(key); }}>
              <Text style={[styles.segText, { color: format === key ? '#0A0B0D' : C.muted }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle}>Сховати початок і кінець</Text>
            <Text style={styles.rowSub}>
              {empty ? 'Уся поїздка поруч із початком чи кінцем, тож маршруту на картинці не буде'
                : `Маршрут у межах ${HIDE_RADIUS} м від старту й фінішу не видно`}
            </Text>
          </View>
          <Switch value={hideEnds} onValueChange={setHideEnds} trackColor={{ true: C.accent }}
            accessibilityLabel="Сховати початок і кінець" />
        </View>
        <Pressable style={styles.btn} onPress={share} disabled={busy}>
          {busy ? <ActivityIndicator color="#0A0B0D" /> : <Ionicons name="share-outline" size={18} color="#0A0B0D" />}
          <Text style={styles.btnText}>Поділитися</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 16 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { color: C.text, fontSize: 22, fontWeight: '900' },
  preview: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  frame: { borderRadius: R.sm, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: C.border },
  offscreen: { position: 'absolute', left: -5000, top: 0 },
  seg: { flexDirection: 'row', gap: 4, padding: 4, marginTop: 14, borderRadius: R.sm, backgroundColor: 'rgba(255,255,255,0.05)' },
  segBtn: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segText: { fontSize: 14, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 14 },
  rowTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
  rowSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  btn: {
    flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', height: 54, borderRadius: R.md,
    backgroundColor: C.accent,
  },
  btnText: { color: '#0A0B0D', fontSize: 16, fontWeight: '800' },
});
