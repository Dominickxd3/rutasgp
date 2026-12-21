import type { GeofenceMapLabel } from '../../../geocercas/utilidades/geofence-labels';
import { REVEAL_ZOOM } from '../map.config';
import { createGeofenceLabel, updateGeofenceLabel } from '../geofence-label';

interface Entry {
  overlay: google.maps.OverlayView;
  element: HTMLDivElement;
  label: GeofenceMapLabel;
}

/**
 * Marcadores de las geocercas en Google Maps. Cada uno es un OverlayView con el
 * mismo elemento HTML que usa MapLibre (mismos estilos). Cambiar un color solo
 * actualiza su estilo: no se vuelve a crear el mapa ni el marcador.
 */
export class GeofenceLabelLayer {
  private readonly entries = new Map<string, Entry>();
  private readonly zoomListener: google.maps.MapsEventListener;
  private vehiclesShown = false;
  private onSelect: ((id: string) => void) | null = null;

  constructor(private readonly map: google.maps.Map) {
    this.zoomListener = map.addListener('zoom_changed', () => {
      this.entries.forEach((entry) => this.refresh(entry));
    });
  }

  /** Al tocar un marcador (abre la ficha de la ubicación). */
  setOnSelect(handler: ((id: string) => void) | null): void {
    this.onSelect = handler;
  }

  /** Con la capa de vehículos, de cerca el ícono de la sede deja su lugar a los camiones. */
  setVehiclesShown(shown: boolean): void {
    if (this.vehiclesShown === shown) return;
    this.vehiclesShown = shown;
    this.entries.forEach((entry) => this.refresh(entry));
  }

  private refresh({ element, label }: Pick<Entry, 'element' | 'label'>): void {
    const zoom = this.map.getZoom() ?? 0;
    updateGeofenceLabel(element, label, zoom);
    element.hidden = this.vehiclesShown && zoom >= REVEAL_ZOOM && (label.count ?? 0) > 0;
  }

  sync(labels: GeofenceMapLabel[] | null | undefined): void {
    const seen = new Set<string>();
    for (const label of labels ?? []) {
      seen.add(label.id);
      const existing = this.entries.get(label.id);
      if (existing) {
        const moved = existing.label.position.latitude !== label.position.latitude
          || existing.label.position.longitude !== label.position.longitude;
        existing.label = label;
        this.refresh(existing);
        if (moved) existing.overlay.draw();
        continue;
      }
      const element = createGeofenceLabel((id) => this.onSelect?.(id));
      google.maps.OverlayView.preventMapHitsAndGesturesFrom(element);
      this.refresh({ element, label });
      const entry: Entry = { overlay: this.createOverlay(element, () => entry.label), element, label };
      this.entries.set(label.id, entry);
      entry.overlay.setMap(this.map);
    }
    for (const [id, entry] of this.entries) {
      if (seen.has(id)) continue;
      entry.overlay.setMap(null);
      this.entries.delete(id);
    }
  }

  destroy(): void {
    this.zoomListener.remove();
    this.entries.forEach((entry) => entry.overlay.setMap(null));
    this.entries.clear();
  }

  /** google.maps.OverlayView solo existe después de cargar la API: se arma aquí. */
  private createOverlay(element: HTMLDivElement, current: () => GeofenceMapLabel): google.maps.OverlayView {
    const overlay = new google.maps.OverlayView();
    // overlayMouseTarget: el único panel que recibe clics
    overlay.onAdd = () => overlay.getPanes()?.overlayMouseTarget.appendChild(element);
    overlay.onRemove = () => element.remove();
    overlay.draw = () => {
      const { position } = current();
      const point = overlay.getProjection()?.fromLatLngToDivPixel(
        new google.maps.LatLng(position.latitude, position.longitude),
      );
      if (!point) return;
      element.style.left = `${point.x}px`;
      element.style.top = `${point.y}px`;
      // Encima de los camiones; entre marcadores, el de más al sur adelante, para que no tape al otro
      element.style.zIndex = String(Math.round((90 - position.latitude) * 100_000));
    };
    return overlay;
  }
}
