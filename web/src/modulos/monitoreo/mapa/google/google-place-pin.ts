import type { LatLng } from '../../../../utilidades/geo';
import type { PlacePin } from '../../../geocercas/tipos/locations-map.types';

/** Rojo reservado para el marcador provisional: ninguna categoría lo usa. */
export const PLACE_PIN_COLOR = '#dc2626';
const PIN_PATH = 'M0 0C-7-10-11-15-11-22a11 11 0 1 1 22 0C11-15 7-10 0 0zM0-26a4 4 0 1 0 0 8 4 4 0 0 0 0-8z';

/** Marcador del lugar buscado, con su nombre encima. */
export class PlacePinLayer {
  private marker: google.maps.Marker | null = null;

  constructor(private readonly map: google.maps.Map, private readonly onMove: (point: LatLng) => void) {}

  /** Mientras se dibuja no recibe clics, para poder marcar vértices debajo de él. */
  sync(pin: PlacePin | null, placing: boolean): void {
    if (!pin) {
      this.marker?.setMap(null);
      this.marker = null;
      return;
    }
    if (!this.marker) {
      const marker = new google.maps.Marker({ map: this.map, zIndex: 60 });
      marker.addListener('dragend', () => {
        const position = marker.getPosition();
        if (position) this.onMove({ latitude: position.lat(), longitude: position.lng() });
      });
      this.marker = marker;
    }
    this.marker.setOptions({
      position: { lat: pin.latitude, lng: pin.longitude },
      draggable: !placing,
      clickable: !placing,
      title: `${pin.name}: arrastra para corregir la ubicación`,
      icon: {
        path: PIN_PATH, scale: 1.25, fillColor: PLACE_PIN_COLOR, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 1.5,
        anchor: new google.maps.Point(0, 0), labelOrigin: new google.maps.Point(0, -46),
      },
      label: { text: pin.name, className: 'place-pin-label', color: '#18181b', fontSize: '12px', fontWeight: '600' },
    });
  }
}
