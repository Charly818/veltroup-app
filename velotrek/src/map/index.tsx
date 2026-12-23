// iOS: Apple Maps через react-native-maps.
// Must stay .tsx: Metro tries every platform variant per extension, so index.ts would win over index.android.tsx.
// Android: MapLibre + OpenFreeMap (index.android.tsx) з тим самим API.
export { default as MapView, Marker, Polyline } from 'react-native-maps';
export type MapViewRef = import('react-native-maps').default;
