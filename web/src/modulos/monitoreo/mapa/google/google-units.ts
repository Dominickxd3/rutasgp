import { MarkerClusterer, SuperClusterAlgorithm, type Renderer } from '@googlemaps/markerclusterer';

import type { FleetUnit } from '../../../flota/tipos/fleet.types';
import { spreadOverlapping } from '../../utilidades/spread-markers';
import { buildPopupHtml, vehicleKind } from '../fleet.utils';

/** Hasta este zoom se agrupan; por encima, los que coinciden se separan (spiderfy). */
const CLUSTER_MAX_ZOOM = 16;
/** En grupos separados más grandes, la placa solo se muestra en el elegido (las demás, al pasar el cursor). */
const LABELED_GROUP_MAX = 6;

// Íconos de camión de siempre: en ruta (velocidad > 0) o parado
const ICONS = { moving: '/vehicles/camion ruta.png', stopped: '/vehicles/camion parado.png' };
const ICON_PX = 38;

function unitIcon(moving: boolean): google.maps.Icon {
  return {
    url: moving ? ICONS.moving : ICONS.stopped,
    scaledSize: new google.maps.Size(ICON_PX, ICON_PX),
    anchor: new google.maps.Point(ICON_PX / 2, ICON_PX / 2),
    labelOrigin: new google.maps.Point(ICON_PX / 2, ICON_PX + 8),
  };
}

/** Agrupación: círculo oscuro con el número de vehículos y un halo suave. */
const clusterRenderer: Renderer = {
  render({ count, position }) {
    const size = count >= 30 ? 52 : count >= 10 ? 46 : 40;
    const c = size / 2;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">`
      + `<circle cx="${c}" cy="${c}" r="${c}" fill="#18181b" fill-opacity="0.12"/>`
      + `<circle cx="${c}" cy="${c}" r="${c - 5}" fill="#18181b" stroke="#fff" stroke-width="2.5"/></svg>`;
    return new google.maps.Marker({
      position,
      icon: { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
        scaledSize: new google.maps.Size(size, size), anchor: new google.maps.Point(c, c) },
      label: { text: String(count), color: '#ffffff', fontSize: '13px', fontWeight: '700' },
      zIndex: 1_000 + count,
      title: `${count} vehículos`,
    });
  },
};

/**
 * Vehículos de la flota: un marcador por unidad (ícono de camión), reutilizado en cada
 * actualización GPS, agrupado por proximidad hasta el zoom 16 y separado (sin
 * cambiar sus coordenadas reales) cuando varios coinciden con más acercamiento.
 */
export class UnitLayer {
  private readonly markers = new Map<string, google.maps.Marker>();
  private readonly clusterer: MarkerClusterer;
  private readonly popup = new google.maps.InfoWindow({ maxWidth: 300 });
  private units = new Map<string, FleetUnit>();
  private activeId: string | null = null;
  private selectedId: string | null = null;

  constructor(private readonly map: google.maps.Map, private readonly onSelect: (unit: FleetUnit) => void) {
    this.clusterer = new MarkerClusterer({
      map,
      renderer: clusterRenderer,
      algorithm: new SuperClusterAlgorithm({ radius: 70, maxZoom: CLUSTER_MAX_ZOOM }),
    });
    this.popup.addListener('closeclick', () => { this.activeId = null; });
    map.addListener('zoom_changed', () => this.spread());
  }

  update(units: FleetUnit[]): void {
    this.units = new Map(units.map((unit) => [unit.idUnidad, unit]));
    const added: google.maps.Marker[] = [];
    const removed: google.maps.Marker[] = [];
    for (const [id, marker] of this.markers) {
      if (this.units.has(id)) continue;
      removed.push(marker);
      this.markers.delete(id);
    }
    for (const unit of units) {
      const position = { lat: unit.latitud, lng: unit.longitud };
      const moving = unit.velocidad > 0;
      const existing = this.markers.get(unit.idUnidad);
      if (existing) {
        existing.setPosition(position);
        if (existing.get('moving') !== moving) {
          existing.set('moving', moving);
          existing.setIcon(unitIcon(moving));
        }
        continue;
      }
      const marker = new google.maps.Marker({
        position,
        icon: unitIcon(moving),
        title: `${unit.placa}${vehicleKind(unit) === 'car' ? ' (auto)' : ''}`,
        label: this.label(unit.placa),
        optimized: true,
      });
      marker.set('moving', moving);
      marker.addListener('click', () => {
        const current = this.units.get(unit.idUnidad);
        if (current) this.onSelect(current);
      });
      this.markers.set(unit.idUnidad, marker);
      added.push(marker);
    }
    if (removed.length) this.clusterer.removeMarkers(removed, true);
    if (added.length) this.clusterer.addMarkers(added, true);
    // Reagrupa una sola vez por actualización (no por camión)
    this.clusterer.render();
    this.spread();
    this.refreshPopup();
  }

  /** Deja el vehículo elegido encima de los demás (y con su placa visible). */
  select(id: string | null): void {
    const previous = this.selectedId ? this.markers.get(this.selectedId) : undefined;
    this.selectedId = id;
    previous?.setZIndex(undefined);
    const marker = id ? this.markers.get(id) : undefined;
    marker?.setZIndex(2_000);
    this.spread();
  }

  showPopup(unit: FleetUnit): void {
    this.activeId = unit.idUnidad;
    this.popup.setContent(buildPopupHtml(unit));
    this.popup.setPosition({ lat: unit.latitud, lng: unit.longitud });
    this.popup.open({ map: this.map });
  }

  closePopup(): void {
    this.activeId = null;
    this.popup.close();
  }

  get all(): FleetUnit[] {
    return [...this.units.values()];
  }

  find(id: string): FleetUnit | undefined {
    return this.units.get(id);
  }

  destroy(): void {
    this.popup.close();
    this.clusterer.clearMarkers();
    this.markers.clear();
  }

  /** Con zoom alto, reparte alrededor de su centro los vehículos que se tapan. */
  private spread(): void {
    const zoom = this.map.getZoom() ?? 0;
    const separated = zoom > CLUSTER_MAX_ZOOM
      ? spreadOverlapping([...this.units.values()].map((unit) => ({
        id: unit.idUnidad, position: { lng: unit.longitud, lat: unit.latitud },
      })), zoom, 34, 44)
      : new Map<string, { lng: number; lat: number; group: number }>();
    for (const [id, marker] of this.markers) {
      const unit = this.units.get(id);
      if (!unit) continue;
      const shown = separated.get(id) ?? { lng: unit.longitud, lat: unit.latitud, group: 1 };
      const labeled = shown.group <= LABELED_GROUP_MAX || id === this.selectedId;
      if (marker.get('labeled') !== labeled) {
        marker.set('labeled', labeled);
        marker.setLabel(labeled ? this.label(unit.placa) : null);
      }
      const current = marker.getPosition();
      if (current && Math.abs(current.lat() - shown.lat) < 1e-10 && Math.abs(current.lng() - shown.lng) < 1e-10) continue;
      marker.setPosition({ lat: shown.lat, lng: shown.lng });
    }
  }

  private label(text: string): google.maps.MarkerLabel {
    return { text, color: '#000000', fontSize: '11px', fontWeight: '700', className: 'gmap-unit-label' };
  }

  private refreshPopup(): void {
    if (!this.activeId) return;
    const unit = this.units.get(this.activeId);
    if (!unit) { this.closePopup(); return; }
    this.popup.setContent(buildPopupHtml(unit));
    this.popup.setPosition({ lat: unit.latitud, lng: unit.longitud });
  }
}
