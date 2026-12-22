import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, Linking, Platform, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import HTML from './webhtml';
import { readHealth, watchHealth, openHealth } from './health';
import { startTips, loadPrices, buyTip, SKUS } from './iap';
import { AdArea, initMonetization } from './monetize';

// Widgets and alternate icons are optional extras: load them lazily so a failure
// in either native module can never stop the main screen from showing.
// Temporarily switched off while the launch crash is investigated (full version saved separately).
function getWidgets() {
  return [];
}
async function setIcon() {
  throw new Error('alternate icons are disabled in this build');
}
let lastError = '';
// Android draws under the status and navigation bars; keep the web UI between them.
// iOS keeps its original full-screen layout (the page handles its own safe areas).
const ANDROID = Platform.OS === 'android';
const Shell = ANDROID
  ? ({ children, style }) => (<SafeAreaProvider><SafeAreaView edges={['top', 'bottom']} style={style}>{children}</SafeAreaView></SafeAreaProvider>)
  : View;

export default function App() {
  const [err, setErr] = useState('');
  const web = useRef(null);
  const ready = useRef(false);
  const [theme, setTheme] = useState('dark');
  // Bumped when the system kills the web process: a fresh WebView is the only way back,
  // because reload() has no page to load for an inline HTML source.
  const [webKey, setWebKey] = useState(0);
  const restart = () => { ready.current = false; setWebKey((k) => k + 1); };
  const sync = useCallback(async () => {
    if (!ready.current) return;
    try {
      const data = await readHealth();
      web.current?.injectJavaScript(`window.healthApply(${JSON.stringify(data)});true;`);
    } catch (e) {
      web.current?.injectJavaScript(`window.healthError(${JSON.stringify(String(e.message || e))});true;`);
    }
  }, []);
  // Debounced so a burst of Health changes triggers one read.
  const timer = useRef(null);
  const soon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(sync, 1500);
  }, [sync]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    // Refresh every minute while the app is on screen, and whenever Health reports new data.
    const tick = setInterval(() => { if (AppState.currentState === 'active') sync(); }, 60000);
    let stop = () => {};
    const t = setTimeout(() => { try { stop = watchHealth(soon); } catch {} }, 3000);
    return () => { sub.remove(); clearInterval(tick); clearTimeout(t); stop(); };
  }, [sync, soon]);
  const call = (fn, v) => web.current?.injectJavaScript(`window.${fn}(${JSON.stringify(v)});true;`);
  useEffect(() => startTips((r) => call('tipResult', r)), []);
  useEffect(() => { initMonetization(); }, []);
  // Edge-to-edge Android does not resize the window for the keyboard: make room for it here,
  // and fold the ad away so it does not sit right above the keys.
  const [kb, setKb] = useState(0);
  useEffect(() => {
    if (!ANDROID) return undefined;
    const show = Keyboard.addListener('keyboardDidShow', (e) => setKb(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  // Hardware back closes sheets and settings first; the page answers 'exit' on the home screen.
  useEffect(() => {
    if (!ANDROID) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!ready.current) return false;
      web.current?.injectJavaScript("window.hwBack()||window.ReactNativeWebView.postMessage('exit');true;");
      return true;
    });
    return () => sub.remove();
  }, []);
  const onMessage = async (e) => {
    const msg = e.nativeEvent.data;
    if (msg === 'sync') return sync();
    if (msg === 'exit') { BackHandler.exitApp(); return; }
    if (msg.startsWith('theme:')) { setTheme(msg.slice(6) === 'light' ? 'light' : 'dark'); return; }
    if (msg.startsWith('err:')) { setErr(msg.slice(4)); return; }
    if (msg.startsWith('w:')) {
      // Summary for the home-screen widgets.
      try {
        const data = JSON.parse(msg.slice(2));
        for (const w of getWidgets()) {
          try { w.updateSnapshot(data); } catch (e) { lastError = 'widget update: ' + String(e?.message || e); }
        }
      } catch {}
      return;
    }
    if (msg.startsWith('icon:')) {
      const name = msg.slice(5);
      try {
        await setIcon(name === 'default' ? null : name);
        call('iconResult', name);
      } catch { call('iconResult', null); }
      return;
    }
    if (SKUS.includes(msg)) {
      try { await buyTip(msg); } catch (err) { call('tipResult', err.code === 'user-cancelled' ? 'cancel' : 'fail'); }
    }
  };
  const bg = theme === 'light' ? '#F2F2F7' : '#000';
  return (
    <Shell style={{ flex: 1, backgroundColor: bg }}>
      <StatusBar style={theme === 'light' ? 'dark' : 'light'} />
      <WebView
        key={webKey}
        ref={web}
        source={{ html: HTML, baseUrl: 'https://localhost' }}
        originWhitelist={['*']}
        style={{ backgroundColor: bg }}
        domStorageEnabled
        bounces={false}
        scrollEnabled
        allowsLinkPreview={false}
        setBuiltInZoomControls={false}
        textZoom={100}
        contentInsetAdjustmentBehavior="never"
        onLoadEnd={() => { ready.current = true; sync(); loadPrices().then((p) => call('tipPrices', p)).catch(() => {}); }}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={(r) => {
          if (r.url.startsWith('https://localhost') || r.url === 'about:blank') return true;
          if (r.url.startsWith('hc:')) { openHealth(); return false; }
          Linking.openURL(r.url);
          return false;
        }}
        injectedJavaScriptBeforeContentLoaded={"window.onerror=function(m,s,l){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('err:'+m+' @'+l)};true;"}
        onContentProcessDidTerminate={restart}
        onRenderProcessGone={restart}
        onError={(e) => setErr('WebView: ' + (e.nativeEvent?.description || 'load error'))}
      />
      <View style={kb ? { height: kb, overflow: 'hidden', opacity: 0 } : null}><AdArea /></View>
      {__DEV__ && err ? (
        <Text selectable onPress={() => setErr('')} style={{ position: 'absolute', left: 16, right: 16, bottom: 110, color: '#FF6B8B', backgroundColor: '#1C1C1E', padding: 12, borderRadius: 12, fontSize: 12 }}>
          {err + (lastError ? '\n' + lastError : '')}
        </Text>
      ) : null}
    </Shell>
  );
}
