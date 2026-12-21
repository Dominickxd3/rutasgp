import * as maplibregl from 'maplibre-gl';

import type { GeofenceMapLabel } from '../../geocercas/utilidades/geofence-labels';
import { createGeofenceLabel, updateGeofenceLabel } from './geofence-label';

/** Marcadores de las geocercas en el mapa MapLibre (respaldo de Google). */
export class MapLibreGeofenceLabels {
  private readonly markers = new Map<string, maplibregl.Marker>();
  private labels: GeofenceMapLabel[] = [];
  private readonly onZoom = () => this.render();
  private onSelect: ((id: string) => void) | null = null;

  constructor(private readonly map: maplibregl.Map) {
    map.on('zoomend', this.onZoom);
  }

  setOnSelect(handler: ((id: string) => void) | null): void {
    this.onSelect = handler;
  }

  sync(labels: GeofenceMapLabel[] | null | undefined): void {
    this.labels = labels ?? [];
    this.render();
  }

  destroy(): void {
    this.map.off('zoomend', this.onZoom);
    this.markers.forEach((marker) => marker.remove());
    this.markers.clear();
  }

  private render(): void {
    const zoom = this.map.getZoom();
    const seen = new Set<string>();
    for (const label of this.labels) {
      seen.add(label.id);
      let marker = this.markers.get(label.id);
      if (!marker) {
        marker = new maplibregl.Marker({ element: createGeofenceLabel((id) => this.onSelect?.(id)), anchor: 'bottom' });
        this.markers.set(label.id, marker);
      }
      marker.setLngLat([label.position.longitude, label.position.latitude]).addTo(this.map);
      updateGeofenceLabel(marker.getElement(), label, zoom);
    }
    for (const [id, marker] of this.markers) {
      if (seen.has(id)) continue;
      marker.remove();
      this.markers.delete(id);
    }
  }
}
