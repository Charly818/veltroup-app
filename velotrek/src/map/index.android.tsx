// Android: MapLibre + OpenFreeMap (без ключа, без лімітів).
// Тонка обгортка з тим самим підмножинним API, що й react-native-maps на iOS,
// щоб екрани не знали, яка карта під капотом.
import {
  Camera, CameraRef, GeoJSONSource, Layer, Map, MapRef, Marker as MLMarker, UserLocation,
} from '@maplibre/maplibre-react-native';
import { forwardRef, ReactElement, ReactNode, useId, useImperativeHandle, useMemo, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';

type LatLng = { latitude: number; longitude: number };
type Padding = { top?: number; right?: number; bottom?: number; left?: number };

export type MapViewRef = {
  animateCamera(c: { center?: LatLng; zoom?: number; heading?: number; altitude?: number }, o?: { duration?: number }): void;
  getCamera(): Promise<{ heading: number; zoom: number; center: LatLng }>;
  fitToCoordinates(coords: LatLng[], o?: { edgePadding?: Padding; animated?: boolean }): void;
};

type Props = {
  style?: StyleProp<ViewStyle>;
  mapStyle?: string;
  showsUserLocation?: boolean;
  followsUserLocation?: boolean;
  mapPadding?: Padding;
  attributionPosition?: { top: number; left: number } | { bottom: number; left: number };
  onPanDrag?: () => void;
  onRegionChangeComplete?: () => void;
  onMapReady?: () => void;
  onUserLocationChange?: (e: any) => void;
  children?: ReactNode;
  // пропси Apple/Google Maps, які тут не потрібні
  [k: string]: any;
};

const DEFAULT_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const pad = (p?: Padding) => ({ top: p?.top ?? 0, right: p?.right ?? 0, bottom: p?.bottom ?? 0, left: p?.left ?? 0 });

export const MapView = forwardRef<MapViewRef, Props>(function MapView(props, ref) {
  const map = useRef<MapRef>(null);
  const cam = useRef<CameraRef>(null);
  const padding = pad(props.mapPadding);

  useImperativeHandle(ref, () => ({
    animateCamera(c, o) {
      if (!c.center) { if (c.zoom != null) cam.current?.zoomTo(c.zoom, { duration: o?.duration ?? 500 }); return; }
      cam.current?.easeTo({
        center: [c.center.longitude, c.center.latitude],
        ...(c.zoom != null ? { zoom: c.zoom } : {}),
        ...(c.heading != null ? { bearing: c.heading } : {}),
        // без padding: нативна частина сама додає contentInset, інакше відступ подвоюється
        duration: o?.duration ?? 500,
      });
    },
    async getCamera() {
      const v = await map.current!.getViewState();
      return { heading: v.bearing ?? 0, zoom: v.zoom, center: { latitude: v.center[1], longitude: v.center[0] } };
    },
    fitToCoordinates(coords, o) {
      if (!coords.length) return;
      let w = 180, s = 90, e = -180, n = -90;
      for (const p of coords) {
        w = Math.min(w, p.longitude); e = Math.max(e, p.longitude);
        s = Math.min(s, p.latitude); n = Math.max(n, p.latitude);
      }
      cam.current?.fitBounds([w, s, e, n], { padding: pad(o?.edgePadding), duration: o?.animated === false ? 0 : 600 });
    },
  }), []);

  return (
    <Map
      ref={map}
      style={props.style}
      mapStyle={props.mapStyle || DEFAULT_STYLE}
      contentInset={padding}
      compass={false}
      logo={false}
      attribution
      attributionPosition={props.attributionPosition ?? { top: 8, left: 8 }}
      touchPitch={false}
      onRegionWillChange={e => { if (e.nativeEvent.userInteraction) props.onPanDrag?.(); }}
      onRegionDidChange={() => props.onRegionChangeComplete?.()}
      onDidFinishLoadingMap={() => props.onMapReady?.()}
    >
      <Camera
        ref={cam}
        initialViewState={{ center: [30.52, 50.45], zoom: 11 }}
        trackUserLocation={props.followsUserLocation ? 'default' : undefined}
      />
      {props.showsUserLocation ? <UserLocation /> : null}
      {props.children}
    </Map>
  );
});

export function Marker({ coordinate, anchor, children }: {
  coordinate: LatLng; anchor?: { x: number; y: number }; children?: ReactNode; [k: string]: any;
}) {
  const a = anchor ?? { x: 0.5, y: 1 };
  const where = a.y < 0.25 ? 'top' : a.y > 0.75 ? 'bottom' : '';
  const side = a.x < 0.25 ? 'left' : a.x > 0.75 ? 'right' : '';
  const ml = (where && side ? `${where}-${side}` : where || side || 'center') as any;
  return (
    <MLMarker lngLat={[coordinate.longitude, coordinate.latitude]} anchor={ml}>
      {(children as ReactElement) ?? <View />}
    </MLMarker>
  );
}

/** Лінія; strokeColors — колір для кожної вершини (як у react-native-maps). */
export function Polyline({ coordinates, strokeColors, strokeColor = '#fff', strokeWidth = 4 }: {
  coordinates: LatLng[]; strokeColors?: string[]; strokeColor?: string; strokeWidth?: number; [k: string]: any;
}) {
  const id = 'pl' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const data = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    if (strokeColors && strokeColors.length === coordinates.length) {
      // відрізок між сусідніми точками фарбуємо кольором кінцевої точки
      for (let i = 1; i < coordinates.length; i++) {
        const a = coordinates[i - 1], b = coordinates[i];
        features.push({
          type: 'Feature', properties: { c: strokeColors[i] },
          geometry: { type: 'LineString', coordinates: [[a.longitude, a.latitude], [b.longitude, b.latitude]] },
        });
      }
    } else if (coordinates.length > 1) {
      features.push({
        type: 'Feature', properties: { c: strokeColor },
        geometry: { type: 'LineString', coordinates: coordinates.map(p => [p.longitude, p.latitude]) },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [coordinates, strokeColors, strokeColor]);

  return (
    // tolerance 0: інакше на дрібному масштабі карта викидає відрізки по кілька метрів і маршрут зникає
    <GeoJSONSource id={id} data={data} tolerance={0}>
      <Layer
        id={id + 'l'}
        type="line"
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{ 'line-color': ['get', 'c'], 'line-width': strokeWidth }}
      />
    </GeoJSONSource>
  );
}

export default MapView;
