import type { MutableRefObject } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LatLng } from '../../../utilidades/geo';
import type { FleetUnit } from '../../flota/tipos/fleet.types';
import type { Geofence, GeofenceShape, GeofenceRecord } from '../../geocercas/tipos/geofence.types';
import type { HistoryVisualization } from '../../historial/tipos/history.types';
import type { MobileLiveResult } from '../../celulares/servicios/mobile-devices.service';
import type { MapProviderId } from '../tipos/map-provider.types';
import type { GeofenceMapLabel } from '../../geocercas/utilidades/geofence-labels';
import type { PlaybackPosition } from '../../recorridos/utilidades/trip-playback';
export interface FleetMapHandle {
  /** popup: false = sin globo en el mapa (la ficha va en el panel). */
  focusUnit: (unit: FleetUnit, options?: { popup?: boolean }) => void;
  fitAll: () => void;
  resize: () => void;
  panTo?: (lngLat: [number, number]) => void;
  /** Encuadra los puntos [lng, lat]; con uno solo, acerca el mapa a él. */
  fitPoints?: (points: [number, number][]) => void;
  /** Centra el mapa en el punto [lng, lat] y lo acerca un nivel. */
  zoomInAt?: (lngLat: [number, number]) => void;
}
export interface FleetMapProps {
  units: FleetUnit[];
  onSelect?: (unit: FleetUnit) => void;
  geofences: Geofence[];
  geofenceRecords?: GeofenceRecord[];
  geofence: Geofence | null;
  draftVertices: LatLng[];
  placingShape: GeofenceShape | null;
  onPickPoint?: (point: LatLng) => void;
  onDraftVertexMove?: (index: number, point: LatLng) => void;
  onGeofenceChange?: (geofence: Geofence) => void;
  history: HistoryVisualization | null;
  showGpsGaps: boolean;
  /** Parada elegida del recorrido (1 = primera) y si hay que centrar el mapa en ella. */
  selectedStop?: number | null;
  revealStop?: boolean;
  onStopSelect?: (stop: number | null) => void;
  /** Posición del reproductor del recorrido (null = ocultar). */
  playback?: PlaybackPosition | null;
  /** Recorrido de celulares GPSCamiones y de su camión (null = ocultar). */
  mobileLive?: MobileLiveResult | null;
  /** Nombre de cada geocerca en su color, sin números (null = ocultar). */
  geofenceLabels?: GeofenceMapLabel[] | null;
  /** Al tocar el marcador de una geocerca (pantalla de ubicaciones). */
  onGeofenceLabelSelect?: (id: string) => void;
  /** Fondo del mapa; por defecto, OpenStreetMap. */
  mapProvider?: MapProviderId;
  /** El fondo elegido dejó de responder. */
  onMapProviderFailure?: () => void;
}
export type GeofenceHandleKind =
  | 'center'
  | 'radius'
  | 'vertex'
  | 'midpoint'
  | 'move'
  | 'draft';
export type VehicleKind = 'car' | 'truck';
export interface UnitFeatureProperties {
  idUnidad: string;
  placa: string;
  icon: string;
  moving: number;
}

export interface GeofenceMapRefs {
  mapRef: MutableRefObject<MapLibreMap | null>;
  geofencesRef: MutableRefObject<Geofence[]>;
  geofenceRecordsRef: MutableRefObject<GeofenceRecord[] | undefined>;
  geofenceRef: MutableRefObject<Geofence | null>;
  draftVerticesRef: MutableRefObject<LatLng[]>;
  draftCursorRef: MutableRefObject<LatLng | null>;
  onDraftVertexMoveRef: MutableRefObject<
    ((index: number, point: LatLng) => void) | undefined
  >;
  onGeofenceChangeRef: MutableRefObject<
    ((geofence: Geofence) => void) | undefined
  >;
}
