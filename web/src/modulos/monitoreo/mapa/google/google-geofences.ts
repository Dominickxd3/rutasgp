import { clampGeofenceRadius, type LatLng } from '../../../../utilidades/geo';
import type { Geofence, GeofenceRecord } from '../../../geocercas/tipos/geofence.types';
import type { PlaceInfo } from '../map.types';
import { BoxHandles } from './google-box-handles';
import { geofenceAppearance } from '../../../geocercas/utilidades/geofence-appearance.utils';

const DRAFT_COLOR = '#f59e0b';
/** Tras soltar un vértice o el borde, se espera esto antes de avisar el cambio (una sola vez). */
const COMMIT_DELAY_MS = 200;
/** Alto del ícono: la información se abre encima, sin taparlo. */
const PIN_HEIGHT_PX = 38;

type Shape = google.maps.Polygon | google.maps.Circle;

interface Entry {
  shape: Shape;
  signature: string;
  /** Último estilo aplicado: repetirlo en cada actualización de la flota cortaría el arrastre. */
  applied: string;
  record?: GeofenceRecord;
}

const toLatLng = (point: LatLng): google.maps.LatLngLiteral => ({ lat: point.latitude, lng: point.longitude });
const fromLatLng = (point: google.maps.LatLng): LatLng => ({ latitude: point.lat(), longitude: point.lng() });

function textElement(tag: 'strong' | 'p', text: string): HTMLElement {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

/**
 * Geocercas sobre Google Maps: polígonos y círculos nativos, reutilizados entre
 * actualizaciones. La seleccionada se edita con los controles de Google (vértices,
 * puntos intermedios, borde del círculo y arrastre de toda la figura).
 */
export class GeofenceLayer {
  private readonly entries = new Map<string, Entry>();
  private readonly info = new google.maps.InfoWindow({ maxWidth: 260 });
  private selectedKey: string | null = null;
  private syncing = false;
  private dragging = false;
  private commitTimer: number | undefined;
  private placing = false;
  private readonly boxHandles: BoxHandles;
  private draftLine: google.maps.Polyline;
  private draftArea: google.maps.Polygon;
  private draftMarkers: google.maps.Marker[] = [];
  private draftVertices: LatLng[] = [];

  constructor(
    private readonly map: google.maps.Map,
    private readonly onChange: (geofence: Geofence) => void,
    private readonly onDraftVertexMove: (index: number, point: LatLng) => void,
  ) {
    this.boxHandles = new BoxHandles(map, (polygon, vertices) => this.previewBox(polygon, vertices), () => {
      if (this.selectedKey) this.scheduleCommit(this.selectedKey);
    });
    this.draftLine = new google.maps.Polyline({ map, clickable: false, strokeColor: DRAFT_COLOR, strokeWeight: 2.2, zIndex: 30 });
    this.draftArea = new google.maps.Polygon({ map, clickable: false, strokeOpacity: 0, fillColor: DRAFT_COLOR, fillOpacity: 0.1, zIndex: 29 });
  }

  sync(geofences: Geofence[], records: GeofenceRecord[] | undefined, selected: Geofence | null, keepBox = false): void {
    const seen = new Set<string>();
    let nextSelected: string | null = null;
    geofences.forEach((geofence, index) => {
      const record = records?.[index];
      const key = record?.id ?? `geocerca-${index}`;
      seen.add(key);
      if (geofence === selected) nextSelected = key;
      this.upsert(key, geofence, record);
    });
    for (const [key, entry] of this.entries) {
      if (seen.has(key)) continue;
      entry.shape.setMap(null);
      this.entries.delete(key);
    }
    this.selectedKey = nextSelected;
    if (!nextSelected) this.boxHandles.hide();
    for (const [key, entry] of this.entries) {
      const editable = key === this.selectedKey;
      const color = geofenceAppearance(entry.record).color;
      const boxed = editable && keepBox && entry.shape instanceof google.maps.Polygon && entry.shape.getPath().getLength() === 4;
      if (boxed && !this.placing) this.boxHandles.show(entry.shape as google.maps.Polygon, color);
      else if (editable) this.boxHandles.hide();
      const applied = [color, editable, boxed, this.placing].join();
      if (entry.applied === applied) continue;
      entry.applied = applied;
      entry.shape.setOptions({
        editable: editable && !boxed, draggable: editable, clickable: editable && !this.placing, zIndex: editable ? 20 : 10,
        strokeColor: color, strokeWeight: editable ? 4 : 2.5, fillColor: color, fillOpacity: editable ? 0.22 : 0.12,
      });
    }
  }

  /** Solo la que se edita captura clics (para arrastrarla), y no mientras se dibuja otra. */
  setPlacing(placing: boolean): void {
    this.placing = placing;
    for (const [key, entry] of this.entries) entry.shape.setOptions({ clickable: !placing && key === this.selectedKey });
    if (placing) this.info.close();
  }

  syncDraft(vertices: LatLng[], active: boolean, cursor: LatLng | null): void {
    this.draftVertices = active ? vertices : [];
    const line = this.draftVertices.map(toLatLng);
    if (active && cursor) line.push(toLatLng(cursor));
    this.draftLine.setPath(line.length >= 2 ? line : []);
    this.draftArea.setPaths(this.draftVertices.length >= 3 ? this.draftVertices.map(toLatLng) : []);
    this.draftMarkers.forEach((marker) => marker.setMap(null));
    this.draftMarkers = this.draftVertices.map((vertex, index) => {
      const marker = new google.maps.Marker({
        map: this.map, position: toLatLng(vertex), draggable: true, zIndex: 40,
        title: `Mover el vértice ${index + 1} del polígono`,
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 6, fillColor: '#ffffff', fillOpacity: 1, strokeColor: DRAFT_COLOR, strokeWeight: 2.5 },
      });
      marker.addListener('dragend', () => {
        const position = marker.getPosition();
        if (position) this.onDraftVertexMove(index, fromLatLng(position));
      });
      return marker;
    });
  }

  /** Solo redibuja la línea al cursor (cada movimiento del mouse); no recrea los vértices. */
  moveDraftCursor(cursor: LatLng | null): void {
    if (!this.draftVertices.length) return;
    const line = this.draftVertices.map(toLatLng);
    if (cursor) line.push(toLatLng(cursor));
    this.draftLine.setPath(line.length >= 2 ? line : []);
  }

  closeInfo(): void {
    this.info.close();
  }

  destroy(): void {
    window.clearTimeout(this.commitTimer);
    this.boxHandles.hide();
    this.entries.forEach((entry) => entry.shape.setMap(null));
    this.entries.clear();
    this.draftMarkers.forEach((marker) => marker.setMap(null));
    this.draftLine.setMap(null);
    this.draftArea.setMap(null);
    this.info.close();
  }

  private upsert(key: string, geofence: Geofence, record?: GeofenceRecord): void {
    const signature = JSON.stringify(geofence);
    const style = { strokeOpacity: 0.9 };
    const existing = this.entries.get(key);
    const sameKind = existing && (geofence.shape === 'circle') === (existing.shape instanceof google.maps.Circle);
    if (existing && sameKind) {
      existing.record = record;
      // Si la figura ya está así (el cambio vino de arrastrarla), no se toca
      if (existing.signature !== signature) {
        existing.signature = signature;
        this.applyGeometry(existing.shape, geofence);
      }
      return;
    }
    existing?.shape.setMap(null);
    const shape: Shape = geofence.shape === 'circle'
      ? new google.maps.Circle({ ...style, map: this.map, center: toLatLng(geofence), radius: geofence.radius })
      : new google.maps.Polygon({ ...style, map: this.map, paths: geofence.vertices.map(toLatLng) });
    const entry: Entry = { shape, signature, record, applied: '' };
    this.entries.set(key, entry);
    this.listen(key, entry);
  }

  private applyGeometry(shape: Shape, geofence: Geofence): void {
    this.syncing = true;
    if (shape instanceof google.maps.Circle && geofence.shape === 'circle') {
      shape.setCenter(toLatLng(geofence));
      shape.setRadius(geofence.radius);
    } else if (shape instanceof google.maps.Polygon && geofence.shape === 'polygon') {
      shape.setPaths(geofence.vertices.map(toLatLng));
      this.listenPath(shape);
    }
    this.syncing = false;
  }

  private previewBox(polygon: google.maps.Polygon, vertices: LatLng[]): void {
    this.syncing = true;
    const path = polygon.getPath();
    vertices.forEach((vertex, index) => path.setAt(index, new google.maps.LatLng(toLatLng(vertex))));
    this.syncing = false;
  }

  private listen(key: string, entry: Entry): void {
    const { shape } = entry;
    shape.addListener('drag', () => this.boxHandles.reposition());
    shape.addListener('dragstart', () => { this.dragging = true; });
    shape.addListener('dragend', () => { this.dragging = false; this.scheduleCommit(key); });
    if (shape instanceof google.maps.Circle) {
      shape.addListener('radius_changed', () => this.scheduleCommit(key));
      shape.addListener('center_changed', () => this.scheduleCommit(key));
    } else {
      this.listenPath(shape);
    }
  }

  /** Vértices movidos, agregados (punto intermedio) o quitados. */
  private listenPath(polygon: google.maps.Polygon): void {
    const key = [...this.entries].find(([, entry]) => entry.shape === polygon)?.[0];
    const path = polygon.getPath();
    if (!key || path.get('__escuchado')) return;
    path.set('__escuchado', true);
    ['set_at', 'insert_at', 'remove_at'].forEach((name) => path.addListener(name, () => this.scheduleCommit(key)));
  }

  private scheduleCommit(key: string): void {
    if (this.syncing || this.dragging || key !== this.selectedKey) return;
    window.clearTimeout(this.commitTimer);
    this.commitTimer = window.setTimeout(() => this.commit(key), COMMIT_DELAY_MS);
  }

  private commit(key: string): void {
    const entry = this.entries.get(key);
    if (!entry || key !== this.selectedKey) return;
    let next: Geofence;
    if (entry.shape instanceof google.maps.Circle) {
      const center = entry.shape.getCenter();
      if (!center) return;
      next = { shape: 'circle', ...fromLatLng(center), radius: clampGeofenceRadius(entry.shape.getRadius()) };
    } else {
      const vertices = entry.shape.getPath().getArray().map(fromLatLng);
      if (vertices.length < 3) return;
      next = { shape: 'polygon', vertices };
    }
    entry.signature = JSON.stringify(next);
    this.onChange(next);
  }

  /** Datos de una ubicación sobre su ícono. Se abre al tocar el ícono, no el área de la geocerca. */
  showInfo({ title, detail, position }: PlaceInfo): void {
    const content = document.createElement('div');
    content.className = 'gmap-info';
    content.append(textElement('strong', title), textElement('p', detail));
    this.info.setContent(content);
    this.info.setPosition(toLatLng(position));
    this.info.setOptions({ pixelOffset: new google.maps.Size(0, -PIN_HEIGHT_PX) });
    this.info.open({ map: this.map });
  }
}
