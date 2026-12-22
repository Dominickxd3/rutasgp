import * as maplibregl from 'maplibre-gl';
import type { LatLng } from '../../../utilidades/geo';
import type { PlacePin } from '../../geocercas/tipos/locations-map.types';

/** Marcador provisional del lugar buscado en el mapa de respaldo (MapLibre). */
export class MapLibrePlacePin {
  private marker: maplibregl.Marker | null = null;
  private readonly label = document.createElement('span');

  constructor(private readonly map: maplibregl.Map, private readonly onMove: (point: LatLng) => void) {
    this.label.className = 'place-pin-label place-pin-label--maplibre';
  }

  sync(pin: PlacePin | null, placing: boolean): void {
    if (!pin) {
      this.marker?.remove();
      this.marker = null;
      return;
    }
    if (!this.marker) {
      const marker = new maplibregl.Marker({ color: '#dc2626' });
      marker.getElement().append(this.label);
      marker.on('dragend', () => {
        const { lat, lng } = marker.getLngLat();
        this.onMove({ latitude: lat, longitude: lng });
      });
      this.marker = marker;
    }
    this.label.textContent = pin.name;
    this.marker.getElement().style.pointerEvents = placing ? 'none' : '';
    this.marker.setDraggable(!placing).setLngLat([pin.longitude, pin.latitude]).addTo(this.map);
  }
}
