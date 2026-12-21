import { escapeHtml } from '../../../../utilidades/format';
import type { HistoryStop, HistoryVisualization } from '../../../historial/tipos/history.types';
import { orderedStops, type PlaybackPosition } from '../../../recorridos/utilidades/trip-playback';
import { groupNearby } from '../../utilidades/spread-markers';
import { historyCollections } from '../history.utils';
import {
  coordinatesPath,
  lineFeatures,
  lineOptions,
  OverlayGroup,
  pointFeatures,
  type LineStyle,
} from './google-lines';

/** Patrón de colores del recorrido. */
export const ROUTE_COLORS = {
  gps: '#2563eb', // Recorrido GPS (y tramo estimado, discontinuo)
  stop: '#f59e0b', // Paradas detectadas
  arrival: '#16a34a', // Retorno a planta
  departure: '#18181b', // Salida de planta
  noSignal: '#a1a1aa', // Intervalo sin señal
} as const;

const ENDPOINT_COLOR: Record<string, string> = {
  departure: ROUTE_COLORS.departure,
  arrival: ROUTE_COLORS.arrival,
  start: '#52525b', // Primera posición disponible
  end: '#52525b', // Última posición disponible
};
const GRAY_GAP = new Set(['departure-estimate', 'junction-estimate']);
const BLUE_GAP = new Set(['estimated', 'unmatched']);
/** Por debajo de este zoom, las paradas cercanas se agrupan en un solo marcador. */
const STOP_GROUP_MAX_ZOOM = 15;

const PLACE: Record<NonNullable<HistoryStop['locationType']>, string> = {
  SEDE: 'En sede', CLIENTE: 'Cliente', OTRA: 'Otro lugar', DESCONOCIDA: 'Lugar sin identificar',
};

const clock = new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false });

function gapStyle(kind: string): LineStyle {
  if (kind === 'phone-cover') return { color: '#f97316', weight: 5, opacity: 0.95, zIndex: 12 };
  if (kind === 'coverage-gap') return { color: ROUTE_COLORS.noSignal, weight: 2, opacity: 0.9, dashed: true, zIndex: 11 };
  const color = GRAY_GAP.has(kind) ? ROUTE_COLORS.noSignal : BLUE_GAP.has(kind) ? ROUTE_COLORS.gps : '#f97316';
  return { color, weight: 4, opacity: 0.85, dashed: true, zIndex: 11 };
}

function svgIcon(svg: string, size: number): google.maps.Icon {
  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    scaledSize: new google.maps.Size(size, size),
    anchor: new google.maps.Point(size / 2, size / 2),
  };
}

/** Parada numerada: círculo ámbar con el número; la elegida lleva un anillo oscuro. */
function stopIcon(number: number, selected: boolean): google.maps.Icon {
  const size = 30;
  const ring = selected ? '<circle cx="15" cy="15" r="14" fill="none" stroke="#18181b" stroke-width="2"/>' : '';
  return svgIcon(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${ring}`
    + `<circle cx="15" cy="15" r="10.5" fill="${ROUTE_COLORS.stop}" stroke="#fff" stroke-width="2"/>`
    + `<text x="15" y="18.6" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="${number > 9 ? 9.5 : 11}" font-weight="700" fill="#fff">${number}</text></svg>`, size);
}

/** Paradas cercanas agrupadas a bajo zoom: se ve cuántas son. */
function stopGroupIcon(count: number): google.maps.Icon {
  const size = 36;
  return svgIcon(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">`
    + `<circle cx="18" cy="18" r="17" fill="${ROUTE_COLORS.stop}" fill-opacity="0.2"/>`
    + `<circle cx="18" cy="18" r="13" fill="#fff" stroke="${ROUTE_COLORS.stop}" stroke-width="3"/>`
    + `<text x="18" y="22" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="11" font-weight="700" fill="#18181b">${count}</text></svg>`, size);
}

function endpointIcon(kind: string): google.maps.Icon {
  const color = ENDPOINT_COLOR[kind] ?? '#52525b';
  const glyph = kind === 'departure'
    ? '<rect x="11" y="11" width="8" height="8" rx="1.5" fill="#fff"/>'
    : kind === 'arrival'
      ? '<path d="M10.5 15.2l3 3 6-6.4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'
      : '<circle cx="15" cy="15" r="3" fill="#fff"/>';
  return svgIcon(`<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30">`
    + `<circle cx="15" cy="15" r="11.5" fill="${color}" stroke="#fff" stroke-width="2"/>${glyph}</svg>`, 30);
}

function playbackIcon(signal: PlaybackPosition['signal']): google.maps.Icon {
  const color = signal === 'gps' ? ROUTE_COLORS.gps : ROUTE_COLORS.noSignal;
  return svgIcon(`<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34">`
    + `<circle cx="17" cy="17" r="16" fill="${color}" fill-opacity="0.18"/>`
    + `<circle cx="17" cy="17" r="9" fill="${color}" stroke="#fff" stroke-width="3"/></svg>`, 34);
}

function stopPopupHtml(stop: HistoryStop, number: number): string {
  const minutes = Math.max(1, Math.round(stop.seconds / 60));
  const place = stop.locationType === 'SEDE' && stop.sedeNombre ? stop.sedeNombre : PLACE[stop.locationType ?? 'DESCONOCIDA'];
  const probable = stop.detectionType === 'PROBABLE' ? '<br><small>Parada probable (pocas lecturas GPS)</small>' : '';
  return `<div class="route-popup"><strong>Parada ${String(number).padStart(2, '0')}</strong>`
    + `<span>${clock.format(new Date(stop.start))} · ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}</span>`
    + `<small>${escapeHtml(place)}</small>${probable}</div>`;
}

function gapPopupHtml(p: Record<string, unknown>): string {
  const minutes = Math.round(Number(p.seconds) / 60);
  return `<div class="route-popup"><strong>Intervalo sin señal GPS</strong>`
    + `<span>${clock.format(new Date(String(p.from)))} – ${clock.format(new Date(String(p.to)))} · ${minutes} min</span>`
    + `<small>Distancia recta entre lecturas: ${(Number(p.distance) / 1000).toFixed(2)} km. Trayectoria desconocida.</small></div>`;
}

/**
 * Recorrido de un camión: tramos registrados (línea continua), estimados (discontinua),
 * intervalos sin señal, salida y retorno, paradas numeradas y la posición del reproductor.
 */
export class HistoryLayer extends OverlayGroup {
  private readonly popup = new google.maps.InfoWindow({ maxWidth: 260 });
  private showGaps = false;
  private gapItems: Array<google.maps.Polyline | google.maps.Marker> = [];
  private stops: HistoryStop[] = [];
  private stopMarkers: google.maps.Marker[] = [];
  private selectedStop: number | null = null;
  private onStopSelect: ((number: number | null) => void) | null = null;
  private playback: google.maps.Marker | null = null;
  private lastZoomGrouped: boolean | null = null;
  /** Última parada centrada a pedido del panel: no se vuelve a centrar en cada actualización en vivo. */
  private revealed: number | null = null;

  constructor(map: google.maps.Map) {
    super(map);
    map.addListener('zoom_changed', () => {
      const grouped = (map.getZoom() ?? 0) < STOP_GROUP_MAX_ZOOM;
      if (grouped || this.lastZoomGrouped) this.renderStops();
    });
  }

  update(history: HistoryVisualization | null): void {
    this.popup.close();
    this.clear();
    this.clearStops();
    this.gapItems = [];
    this.stops = [];
    if (!history) return;
    const { observed, gaps, markers } = historyCollections(history);
    for (const feature of lineFeatures(observed)) {
      this.add(new google.maps.Polyline({
        ...lineOptions({ color: ROUTE_COLORS.gps, weight: 5, opacity: 0.95, zIndex: 13 }),
        path: coordinatesPath(feature.geometry.coordinates),
      }));
    }
    for (const feature of lineFeatures(gaps)) {
      const kind = String(feature.properties?.kind ?? '');
      const coverage = kind === 'coverage-gap';
      const line = this.add(new google.maps.Polyline({
        ...lineOptions(gapStyle(kind)),
        clickable: coverage,
        path: coordinatesPath(feature.geometry.coordinates),
      }));
      if (coverage) {
        line.addListener('click', (event: google.maps.PolyMouseEvent) => this.openGap(feature.properties, event.latLng));
        this.gapItems.push(line);
      }
    }
    for (const feature of pointFeatures(markers)) {
      const kind = String(feature.properties?.kind ?? '');
      const [lng, lat] = feature.geometry.coordinates;
      // Las paradas se dibujan aparte, numeradas
      if (kind === 'stop') continue;
      if (kind === 'coverage-gap') {
        const end = this.add(new google.maps.Marker({
          position: { lat, lng }, zIndex: 14,
          icon: { path: google.maps.SymbolPath.CIRCLE, scale: 4, fillColor: '#fff', fillOpacity: 1, strokeColor: ROUTE_COLORS.noSignal, strokeWeight: 1.5 },
        }));
        end.addListener('click', () => this.openGap(feature.properties, end.getPosition() ?? null));
        this.gapItems.push(end);
        continue;
      }
      // Sin etiquetas permanentes: el detalle aparece al tocar el marcador
      const label = String(feature.properties?.label ?? '');
      const marker = this.add(new google.maps.Marker({
        position: { lat, lng }, zIndex: kind === 'departure' || kind === 'arrival' ? 17 : 15, icon: endpointIcon(kind), title: label,
      }));
      marker.addListener('click', () => {
        this.popup.setContent(`<div class="route-popup"><strong>${escapeHtml(label.replace(/ \(.*\)$/, ''))}</strong>`
          + `<span>${escapeHtml(label.match(/\((.*)\)$/)?.[1] ?? '')}</span></div>`);
        this.popup.setPosition(marker.getPosition() ?? null);
        this.popup.open({ map: this.map });
      });
    }
    // Paradas ya ocurridas en lo visible (el Historial dibuja el recorrido de a poco)
    const last = history.result.points.slice(0, history.visiblePoints).at(-1);
    const visibleUntil = last ? Date.parse(last.gpsDate) : 0;
    this.stops = orderedStops(history.result.stops).filter((stop) => Date.parse(stop.end) <= visibleUntil);
    this.renderStops();
    this.applyGapVisibility();
  }

  setShowGaps(show: boolean): void {
    this.showGaps = show;
    this.applyGapVisibility();
  }

  setOnStopSelect(handler: ((number: number | null) => void) | null): void {
    this.onStopSelect = handler;
  }

  /** Resalta la parada; si viene del panel, centra el mapa en ella y muestra su detalle. */
  selectStop(number: number | null, reveal: boolean): void {
    const mustReveal = reveal && number !== null && number !== this.revealed;
    if (this.selectedStop === number && !mustReveal) return;
    this.selectedStop = number;
    this.revealed = reveal ? number : null;
    const stop = number ? this.stops[number - 1] : undefined;
    if (stop && mustReveal) {
      if ((this.map.getZoom() ?? 0) < STOP_GROUP_MAX_ZOOM) this.map.setZoom(STOP_GROUP_MAX_ZOOM + 1);
      this.map.panTo({ lat: stop.latitude, lng: stop.longitude });
    }
    this.renderStops();
    if (stop && number) this.openStop(stop, number);
    else this.popup.close();
  }

  /** Posición del reproductor (null = ocultar). */
  setPlayback(position: PlaybackPosition | null): void {
    if (!position) { this.playback?.setMap(null); this.playback = null; return; }
    const latLng = { lat: position.lat, lng: position.lng };
    if (!this.playback) {
      this.playback = new google.maps.Marker({ map: this.map, position: latLng, zIndex: 30, clickable: false });
    }
    this.playback.setPosition(latLng);
    if (this.playback.get('signal') !== position.signal) {
      this.playback.set('signal', position.signal);
      this.playback.setIcon(playbackIcon(position.signal));
      this.playback.setTitle(position.signal === 'gps' ? 'Posición en el reproductor' : 'Sin señal GPS: última posición conocida');
    }
  }

  override clear(): void {
    super.clear();
    this.setPlayback(null);
  }

  private renderStops(): void {
    this.clearStops();
    const zoom = this.map.getZoom() ?? 0;
    const grouped = zoom < STOP_GROUP_MAX_ZOOM;
    this.lastZoomGrouped = grouped;
    const items = this.stops.map((stop, index) => ({ id: index + 1, position: { lng: stop.longitude, lat: stop.latitude } }));
    const groups = grouped ? groupNearby(items, zoom, 30) : items.map((item) => ({ ids: [item.id], center: item.position }));
    for (const group of groups) {
      if (group.ids.length > 1 && !group.ids.includes(this.selectedStop ?? -1)) {
        const marker = new google.maps.Marker({
          map: this.map, position: group.center, zIndex: 18, icon: stopGroupIcon(group.ids.length),
          title: `Paradas ${group.ids.join(', ')}: acerque el mapa para verlas`,
        });
        marker.addListener('click', () => {
          const bounds = new google.maps.LatLngBounds();
          group.ids.forEach((id) => bounds.extend({ lat: this.stops[id - 1].latitude, lng: this.stops[id - 1].longitude }));
          this.map.fitBounds(bounds, 80);
          if ((this.map.getZoom() ?? 0) < STOP_GROUP_MAX_ZOOM) this.map.setZoom(STOP_GROUP_MAX_ZOOM);
        });
        this.stopMarkers.push(marker);
        continue;
      }
      for (const number of group.ids) {
        const stop = this.stops[number - 1];
        const selected = number === this.selectedStop;
        const marker = new google.maps.Marker({
          map: this.map, position: { lat: stop.latitude, lng: stop.longitude }, zIndex: selected ? 25 : 19,
          icon: stopIcon(number, selected), title: `Parada ${number}`,
        });
        marker.addListener('click', () => {
          this.selectedStop = number;
          this.renderStops();
          this.openStop(stop, number);
          this.onStopSelect?.(number);
        });
        this.stopMarkers.push(marker);
      }
    }
  }

  private clearStops(): void {
    this.stopMarkers.forEach((marker) => {
      google.maps.event.clearInstanceListeners(marker);
      marker.setMap(null);
    });
    this.stopMarkers = [];
  }

  private openStop(stop: HistoryStop, number: number): void {
    this.popup.setContent(stopPopupHtml(stop, number));
    this.popup.setPosition({ lat: stop.latitude, lng: stop.longitude });
    this.popup.open({ map: this.map });
  }

  private applyGapVisibility(): void {
    this.gapItems.forEach((item) => item.setVisible(this.showGaps));
  }

  private openGap(properties: Record<string, unknown> | null, position: google.maps.LatLng | null): void {
    if (!properties || !position) return;
    this.popup.setContent(gapPopupHtml(properties));
    this.popup.setPosition(position);
    this.popup.open({ map: this.map });
  }
}
