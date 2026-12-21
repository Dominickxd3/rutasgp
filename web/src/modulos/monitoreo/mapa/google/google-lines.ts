import type { FeatureCollection, LineString, Point } from 'geojson';

/** Utilidades para dibujar GeoJSON propio (recorridos y paradas) con objetos de Google Maps. */

export interface LineStyle {
  color: string;
  weight: number;
  opacity: number;
  dashed?: boolean;
  zIndex: number;
}

export function lineOptions(style: LineStyle): google.maps.PolylineOptions {
  if (!style.dashed) {
    return { strokeColor: style.color, strokeWeight: style.weight, strokeOpacity: style.opacity, zIndex: style.zIndex, clickable: false };
  }
  // Google no tiene línea discontinua: se dibuja con un símbolo repetido y el trazo invisible
  return {
    strokeOpacity: 0,
    zIndex: style.zIndex,
    clickable: false,
    icons: [{
      icon: { path: 'M 0,-1 0,1', strokeColor: style.color, strokeOpacity: style.opacity, strokeWeight: style.weight, scale: style.weight * 0.75 },
      offset: '0',
      repeat: `${style.weight * 3}px`,
    }],
  };
}

export const coordinatesPath = (coordinates: number[][]): google.maps.LatLngLiteral[] =>
  coordinates.map(([lng, lat]) => ({ lat, lng }));

export function lineFeatures(collection: FeatureCollection) {
  return collection.features.filter((feature) => feature.geometry?.type === 'LineString') as Array<
    GeoJSON.Feature<LineString, Record<string, unknown>>
  >;
}

export function pointFeatures(collection: FeatureCollection) {
  return collection.features.filter((feature) => feature.geometry?.type === 'Point') as Array<
    GeoJSON.Feature<Point, Record<string, unknown>>
  >;
}

/** Círculo de color con borde blanco, como los puntos del mapa anterior. */
export function dotIcon(color: string, radius: number, stroke = '#ffffff', strokeWeight = 2.5): google.maps.Symbol {
  return { path: google.maps.SymbolPath.CIRCLE, scale: radius, fillColor: color, fillOpacity: 1, strokeColor: stroke, strokeWeight };
}

/** Etiqueta bajo un punto; se usa con `labelOrigin` para no tapar el punto. */
export function dotLabel(text: string, size = '11px'): google.maps.MarkerLabel | undefined {
  return text ? { text, color: '#0f172a', fontSize: size, fontWeight: '600', className: 'gmap-point-label' } : undefined;
}

/**
 * Conjunto de objetos que se reemplaza entero en cada actualización. Lo usan las capas
 * que cambian poco (un recorrido elegido, el contraste de un celular): nunca el mapa.
 */
export class OverlayGroup {
  private items: Array<google.maps.Polyline | google.maps.Marker> = [];

  constructor(protected readonly map: google.maps.Map) {}

  protected add<T extends google.maps.Polyline | google.maps.Marker>(item: T): T {
    item.setMap(this.map);
    this.items.push(item);
    return item;
  }

  clear(): void {
    this.items.forEach((item) => {
      google.maps.event.clearInstanceListeners(item);
      item.setMap(null);
    });
    this.items = [];
  }
}
