// iOS: Apple Maps через react-native-maps.
// Android: MapLibre + OpenFreeMap (index.android.tsx) з тим самим API.
export { default as MapView, Marker, Polyline } from 'react-native-maps';
export type MapViewRef = import('react-native-maps').default;
