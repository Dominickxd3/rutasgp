import type { MobileLiveResult } from '../../../celulares/servicios/mobile-devices.service';
import { MOBILE_PHONE_COLOR, MOBILE_TRUCK_COLOR, mobileCollections } from '../mobile.layers';
import { coordinatesPath, dotIcon, dotLabel, lineFeatures, lineOptions, OverlayGroup, pointFeatures } from './google-lines';

const STOP_COLOR: Record<string, string> = {
  POSIBLE_ENTREGA: '#16a34a',
  TRAFICO: '#94a3b8',
  NO_PROGRAMADA: '#dc2626',
  BASE: '#2563eb',
};
const QUALITY_OPACITY: Record<string, number> = { matched: 0.95, raw: 0.6 };
/** Las etiquetas de paradas solo se muestran de cerca, como antes. */
const STOP_LABEL_ZOOM = 14;

/** Celular en contorno (mismo dibujo que el mapa anterior), como SVG. */
const PHONE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="40" viewBox="0 0 26 40">'
  + '<rect x="2.6" y="2.6" width="20.8" height="34.8" rx="5" fill="#fff" stroke="#111827" stroke-width="2.6"/>'
  + '<path d="M2.6 9.6H23.4M2.6 30.4H23.4M9 6.1H17" stroke="#111827" stroke-width="2.6" stroke-linecap="round"/>'
  + '<circle cx="13" cy="33.9" r="1.6" fill="none" stroke="#111827" stroke-width="2.6"/></svg>';
const PHONE_ICON_URL = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(PHONE_SVG)}`;

function phoneScale(zoom: number): number {
  if (zoom <= 10) return 0.6;
  if (zoom >= 18) return 1.4;
  const stops: Array<[number, number]> = [[10, 0.6], [13, 0.85], [16, 1.1], [18, 1.4]];
  for (let i = 1; i < stops.length; i += 1) {
    const [z1, s1] = stops[i];
    const [z0, s0] = stops[i - 1];
    if (zoom <= z1) return s0 + ((zoom - z0) / (z1 - z0)) * (s1 - s0);
  }
  return 1;
}

/** Recorrido del celular (naranja) junto al de su camión (azul), paradas e ícono del celular. */
export class MobileLayer extends OverlayGroup {
  private stopMarkers: Array<{ marker: google.maps.Marker; label: string }> = [];
  private phoneMarkers: google.maps.Marker[] = [];
  private readonly zoomListener: google.maps.MapsEventListener;
  private lastScale = 0;

  constructor(map: google.maps.Map) {
    super(map);
    this.zoomListener = map.addListener('zoom_changed', () => this.applyZoom());
  }

  update(data: MobileLiveResult | null): void {
    this.clear();
    this.stopMarkers = [];
    this.phoneMarkers = [];
    this.lastScale = 0;
    if (!data) return;
    const { trails, points } = mobileCollections(data);
    for (const feature of lineFeatures(trails)) {
      const truck = feature.properties?.kind === 'truck';
      const opacity = QUALITY_OPACITY[String(feature.properties?.quality)] ?? 0.45;
      this.add(new google.maps.Polyline({
        ...lineOptions({ color: truck ? MOBILE_TRUCK_COLOR : MOBILE_PHONE_COLOR, weight: truck ? 6 : 3, opacity, zIndex: truck ? 8 : 9 }),
        path: coordinatesPath(feature.geometry.coordinates),
      }));
    }
    for (const feature of pointFeatures(points)) {
      const [lng, lat] = feature.geometry.coordinates;
      const label = String(feature.properties?.label ?? '');
      if (feature.properties?.kind === 'stop') {
        const color = STOP_COLOR[String(feature.properties?.stopType)] ?? '#64748b';
        const marker = this.add(new google.maps.Marker({
          position: { lat, lng }, zIndex: 17, title: label,
          icon: { ...dotIcon(color, 6, '#ffffff', 2), labelOrigin: new google.maps.Point(0, 2.6) },
        }));
        this.stopMarkers.push({ marker, label });
        continue;
      }
      this.phoneMarkers.push(this.add(new google.maps.Marker({
        position: { lat, lng }, zIndex: 18, title: label, label: dotLabel(label, '12px'),
        opacity: Number(feature.properties?.opacity ?? 1),
      })));
    }
    this.applyZoom();
  }

  destroy(): void {
    this.zoomListener.remove();
    this.clear();
  }

  private applyZoom(): void {
    const zoom = this.map.getZoom() ?? 15;
    const showLabels = zoom >= STOP_LABEL_ZOOM;
    this.stopMarkers.forEach(({ marker, label }) => marker.setLabel(showLabels ? dotLabel(label, '10px') ?? null : null));
    const scale = Math.round(phoneScale(zoom) * 20) / 20;
    if (scale === this.lastScale) return;
    this.lastScale = scale;
    const width = 26 * scale;
    const height = 40 * scale;
    const icon: google.maps.Icon = {
      url: PHONE_ICON_URL,
      scaledSize: new google.maps.Size(width, height),
      anchor: new google.maps.Point(width / 2, height),
      labelOrigin: new google.maps.Point(width / 2, height + 9),
    };
    this.phoneMarkers.forEach((marker) => marker.setIcon(icon));
  }
}
