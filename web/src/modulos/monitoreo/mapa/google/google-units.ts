import { MarkerClusterer, SuperClusterAlgorithm, type Renderer } from '@googlemaps/markerclusterer';

import type { FleetUnit } from '../../../flota/tipos/fleet.types';
import type { Geofence } from '../../../geocercas/tipos/geofence.types';
import { geofenceContains } from '../../../geocercas/utilidades/geofence-overlap';
import { unitsBySede } from '../../../geocercas/utilidades/units-by-area';
import { spreadOverlapping, type LngLat, type SpreadPosition } from '../../utilidades/spread-markers';
import type { UnitPlace } from '../../../flota/utilidades/unit-location.utils';
import { buildPopupHtml, vehicleKind } from '../fleet.utils';
import { REVEAL_ZOOM } from '../map.config';

/** Hasta este zoom se agrupan; por encima, los que coinciden se separan (spiderfy). */
const CLUSTER_MAX_ZOOM = 16;
/** En grupos separados más grandes, la placa solo se muestra en el elegido (las demás, al pasar el cursor). */
const LABELED_GROUP_MAX = 6;
/**
 * Dentro de una geocerca, los vehículos solo se separan si todos caben en ella; si no, se
 * muestran como un contador hasta acercar lo suficiente (o llegar a este zoom).
 */
const FREE_SPREAD_ZOOM = 21;

// Íconos de camión de siempre: en ruta (velocidad > 0) o parado
const ICONS = { moving: '/vehicles/camion ruta.png', stopped: '/vehicles/camion parado.png' };
const ICON_PX = 38;

/** Ícono de camión de la flota (también lo usa el reproductor de recorridos). */
export function unitIcon(moving: boolean): google.maps.Icon {
  return {
    url: moving ? ICONS.moving : ICONS.stopped,
    scaledSize: new google.maps.Size(ICON_PX, ICON_PX),
    anchor: new google.maps.Point(ICON_PX / 2, ICON_PX / 2),
    labelOrigin: new google.maps.Point(ICON_PX / 2, ICON_PX + 8),
  };
}

/**
 * Círculo oscuro con el número de vehículos y un halo suave. `beside`: se dibuja al lado
 * (arriba a la derecha) del punto, para no quedar tapado por el camión elegido.
 */
function countMarker(
  count: number, position: google.maps.LatLngLiteral | google.maps.LatLng, title: string, text = String(count), beside = false,
): google.maps.Marker {
  const size = count >= 30 ? 52 : count >= 10 ? 46 : 40;
  const c = size / 2;
  const shift = beside ? ICON_PX / 2 + c - 6 : 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">`
    + `<circle cx="${c}" cy="${c}" r="${c}" fill="#18181b" fill-opacity="0.12"/>`
    + `<circle cx="${c}" cy="${c}" r="${c - 5}" fill="#18181b" stroke="#fff" stroke-width="2.5"/></svg>`;
  return new google.maps.Marker({
    position,
    icon: { url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
      scaledSize: new google.maps.Size(size, size), anchor: new google.maps.Point(c - shift, c + shift),
      labelOrigin: new google.maps.Point(c, c) },
    label: { text, color: '#ffffff', fontSize: '13px', fontWeight: '700' },
    zIndex: beside ? 2_100 : 1_000 + count,
    title,
  });
}

/** Agrupación por proximidad (zoom bajo). */
const clusterRenderer: Renderer = {
  render: ({ count, position }) => countMarker(count, position, `${count} vehículos`),
};

/**
 * Vehículos de la flota: un marcador por unidad (ícono de camión), reutilizado en cada
 * actualización GPS, agrupado por proximidad hasta el zoom 16 y separado (sin
 * cambiar sus coordenadas reales) cuando varios coinciden con más acercamiento.
 */
export class UnitLayer {
  private readonly markers = new Map<string, google.maps.Marker>();
  private readonly clusterer: MarkerClusterer;
  private readonly popup = new google.maps.InfoWindow({ maxWidth: 300, pixelOffset: new google.maps.Size(0, -ICON_PX / 2) });
  private units = new Map<string, FleetUnit>();
  private places = new Map<string, UnitPlace>();
  private activeId: string | null = null;
  private selectedId: string | null = null;
  /** Geocercas dentro de las cuales los vehículos separados no deben salirse. */
  private boundaries: Geofence[] = [];
  /** Geocercas cuyo marcador (edificio de la sede) ya muestra cuántos vehículos tiene. */
  private countedAreas: Geofence[] = [];
  /** Vehículos dentro de esas geocercas: no entran en la agrupación por cercanía. */
  private inArea = new Map<Geofence, string[]>();
  private clustered = new Set<google.maps.Marker>();
  /** Contadores de los grupos que no caben en su geocerca, por grupo. */
  private readonly badges = new Map<string, google.maps.Marker>();

  constructor(private readonly map: google.maps.Map, private readonly onSelect: (unit: FleetUnit) => void) {
    this.clusterer = new MarkerClusterer({
      map,
      renderer: clusterRenderer,
      algorithm: new SuperClusterAlgorithm({ radius: 70, maxZoom: CLUSTER_MAX_ZOOM }),
    });
    this.popup.addListener('closeclick', () => { this.activeId = null; });
    map.addListener('zoom_changed', () => { this.spread(); this.refreshPopup(); });
  }

  update(units: FleetUnit[]): void {
    this.units = new Map(units.map((unit) => [unit.idUnidad, unit]));
    for (const [id, marker] of this.markers) {
      if (this.units.has(id)) continue;
      if (!this.clustered.has(marker)) marker.setMap(null);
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
    }
    this.regroup();
    this.refreshPopup();
  }

  /** Reparte los vehículos: los de una sede con contador, en ella; los demás, agrupados por cercanía. */
  private regroup(): void {
    this.inArea = new Map([...unitsBySede([...this.units.values()], this.countedAreas)]
      .map(([area, units]) => [area, units.map((unit) => unit.idUnidad)]));
    const inside = new Set([...this.inArea.values()].flat());
    const next = new Set([...this.markers].filter(([id]) => !inside.has(id)).map(([, marker]) => marker));
    const removed = [...this.clustered].filter((marker) => !next.has(marker));
    const added = [...next].filter((marker) => !this.clustered.has(marker));
    this.clustered = next;
    if (removed.length) this.clusterer.removeMarkers(removed, true);
    // Oculto antes de ponerlo en el mapa, para que no parpadee fuera de su lugar
    for (const id of inside) {
      const marker = this.markers.get(id)!;
      if (marker.getMap() === this.map) continue;
      marker.setVisible(false);
      marker.setMap(this.map);
    }
    if (added.length) {
      added.forEach((marker) => marker.setMap(null));
      this.clusterer.addMarkers(added, true);
    }
    // Reagrupa una sola vez por actualización (no por camión)
    this.clusterer.render();
    this.spread();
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

  /** Geocercas visibles: los camiones separados se mantienen dentro de ellas. */
  setBoundaries(geofences: Geofence[]): void {
    this.boundaries = geofences;
    this.spread();
  }

  /** Sedes con contador propio: sus camiones se ven al acercar; de lejos, solo el número de la sede. */
  setCountedAreas(areas: Geofence[]): void {
    if (areas.length === this.countedAreas.length && areas.every((area, index) => area === this.countedAreas[index])) return;
    this.countedAreas = areas;
    this.regroup();
  }

  /** Sede, cliente o zona de cada vehículo, para su ventana. */
  setPlaces(places: Map<string, UnitPlace>): void {
    this.places = places;
    this.refreshPopup();
  }

  showPopup(unit: FleetUnit): void {
    this.activeId = unit.idUnidad;
    this.fillPopup(unit);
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
    for (const marker of this.markers.values()) marker.setMap(null);
    this.clustered.clear();
    this.markers.clear();
    for (const badge of this.badges.values()) badge.setMap(null);
    this.badges.clear();
  }

  /** Con zoom alto, reparte alrededor de su centro los vehículos que se tapan. */
  private spread(): void {
    const zoom = this.map.getZoom() ?? 0;
    const inside = new Set([...this.inArea.values()].flat());
    const separated = zoom > CLUSTER_MAX_ZOOM
      ? this.separate([...this.units.keys()].filter((id) => !inside.has(id)), zoom)
      : new Map<string, SpreadPosition>();
    const collapsed = zoom < FREE_SPREAD_ZOOM ? this.overflowing(separated) : new Map<string, string[]>();
    const hidden = new Set([...collapsed.values()].flat());
    this.syncBadges(collapsed, zoom);
    // Cada sede por separado, para no mezclar los camiones de dos sedes vecinas
    for (const ids of this.inArea.values()) {
      if (zoom < REVEAL_ZOOM) ids.forEach((id) => hidden.add(id));
      else this.separate(ids, zoom).forEach((position, id) => separated.set(id, position));
    }
    for (const [id, marker] of this.markers) {
      const unit = this.units.get(id);
      if (!unit) continue;
      // En un grupo que no cabe en su geocerca solo se ve el vehículo elegido, en su posición real
      const visible = !hidden.has(id) || id === this.selectedId;
      if (marker.getVisible() !== visible) marker.setVisible(visible);
      const real = { lng: unit.longitud, lat: unit.latitud, group: 1 };
      const shown = hidden.has(id) ? real : separated.get(id) ?? real;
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

  private separate(ids: string[], zoom: number): Map<string, SpreadPosition> {
    return spreadOverlapping(ids.map((id) => ({ id, position: this.realPosition(id) })), zoom, 34, 44);
  }

  /** Grupos separados que se saldrían de la geocerca donde están: grupo → ids. */
  private overflowing(separated: Map<string, SpreadPosition>): Map<string, string[]> {
    const groups = new Map<string, string[]>();
    for (const [id, position] of separated) groups.set(position.leader, [...(groups.get(position.leader) ?? []), id]);
    const result = new Map<string, string[]>();
    for (const [leader, ids] of groups) {
      const center = this.centerOf(ids);
      const area = this.boundaries.find((geofence) => geofenceContains(geofence, { latitude: center.lat, longitude: center.lng }));
      if (!area) continue;
      const fits = ids.every((id) => {
        const shown = separated.get(id)!;
        return geofenceContains(area, { latitude: shown.lat, longitude: shown.lng });
      });
      if (!fits) result.set(leader, ids);
    }
    return result;
  }

  private realPosition(id: string): LngLat {
    const unit = this.units.get(id)!;
    return { lat: unit.latitud, lng: unit.longitud };
  }

  private centerOf(ids: string[]): LngLat {
    const units = ids.map((id) => this.units.get(id)!).filter(Boolean);
    return {
      lat: units.reduce((sum, unit) => sum + unit.latitud, 0) / units.length,
      lng: units.reduce((sum, unit) => sum + unit.longitud, 0) / units.length,
    };
  }

  /** Un contador por grupo que no cabe; al tocarlo, acerca el mapa a ese punto. */
  private syncBadges(collapsed: Map<string, string[]>, zoom: number): void {
    for (const [leader, badge] of this.badges) {
      if (collapsed.has(leader)) continue;
      badge.setMap(null);
      this.badges.delete(leader);
    }
    for (const [leader, ids] of collapsed) {
      // Con un camión elegido en el grupo, el contador dice cuántos más hay («+26») y va a su lado
      const withSelected = this.selectedId !== null && ids.includes(this.selectedId);
      const others = withSelected ? ids.length - 1 : ids.length;
      const center = withSelected ? this.realPosition(this.selectedId!) : this.centerOf(ids);
      const key = `${others}:${withSelected}`;
      const previous = this.badges.get(leader);
      if (previous?.get('key') === key) {
        previous.setPosition(center);
        continue;
      }
      previous?.setMap(null);
      const title = withSelected
        ? `${others} vehículos más en este lugar: acerque el mapa para verlos`
        : `${ids.length} vehículos: acerque el mapa para verlos`;
      const badge = countMarker(others, center, title, withSelected ? `+${others}` : String(others), withSelected);
      badge.set('key', key);
      badge.addListener('click', () => {
        this.map.panTo(center);
        this.map.setZoom(Math.min(FREE_SPREAD_ZOOM, (this.map.getZoom() ?? zoom) + 1));
      });
      badge.setMap(this.map);
      this.badges.set(leader, badge);
    }
  }

  private label(text: string): google.maps.MarkerLabel {
    return { text, color: '#000000', fontSize: '11px', fontWeight: '700', className: 'gmap-unit-label' };
  }

  private refreshPopup(): void {
    if (!this.activeId) return;
    const unit = this.units.get(this.activeId);
    if (!unit) { this.closePopup(); return; }
    this.fillPopup(unit);
  }

  /** Se abre sobre el ícono tal como se ve: en una sede llena, separado de los demás. */
  private fillPopup(unit: FleetUnit): void {
    this.popup.setContent(buildPopupHtml(unit, this.places.get(unit.idUnidad)));
    this.popup.setPosition(this.markers.get(unit.idUnidad)?.getPosition() ?? { lat: unit.latitud, lng: unit.longitud });
  }
}
