import { mapConfig } from '../../../../configuracion/map';
import type { LatLng } from '../../../../utilidades/geo';
import type { FleetUnit } from '../../../flota/tipos/fleet.types';
import type { Geofence } from '../../../geocercas/tipos/geofence.types';
import { GeofenceLayer } from './google-geofences';
import { HistoryLayer } from './google-history';
import { contar } from '../../../../compartido/mapas/consumo';
import { loadMapsLibraries } from '../../../../compartido/mapas/google-loader';
import { MobileLayer } from './google-mobile';
import { GeofenceLabelLayer } from './google-geofence-labels';
import { PlacePinLayer } from './google-place-pin';
import { UnitLayer } from './google-units';

/** Lo que el mapa le avisa a React; se reemplaza en cada render sin tocar el mapa. */
export interface MapHandlers {
  onSelect?: (unit: FleetUnit) => void;
  onPickPoint?: (point: LatLng) => void;
  onDraftVertexMove?: (index: number, point: LatLng) => void;
  onGeofenceChange?: (geofence: Geofence) => void;
  onPlacePinMove?: (point: LatLng) => void;
}

export interface GoogleMapInstance {
  element: HTMLDivElement;
  map: google.maps.Map;
  units: UnitLayer;
  geofences: GeofenceLayer;
  history: HistoryLayer;
  mobile: MobileLayer;
  /** Nombres de las geocercas (pantalla de ubicaciones). */
  labels: GeofenceLabelLayer;
  placePin: PlacePinLayer;
  handlers: MapHandlers;
  placing: 'circle' | 'polygon' | null;
}

/** Cierra la ventana de un negocio de Google: no ofrece otra forma que apagar y encender sus íconos. */
export function closeBusinessInfo(map: google.maps.Map): void {
  if (!map.get('clickableIcons')) return;
  map.setOptions({ clickableIcons: false });
  map.setOptions({ clickableIcons: true });
}

let instance: Promise<GoogleMapInstance> | null = null;

/**
 * Única instancia de Google Maps de toda la aplicación. Se crea la primera vez y se
 * reutiliza siempre: cambiar de módulo, filtrar o recibir posiciones GPS solo mueve
 * marcadores y figuras; el mapa (y su carga facturable) no se vuelve a crear.
 */
export function getGoogleMap(): Promise<GoogleMapInstance> {
  instance ??= create().catch((error: unknown) => {
    instance = null; // permite reintentar al volver a montar (por ejemplo, sin conexión)
    throw error;
  });
  return instance;
}

async function create(): Promise<GoogleMapInstance> {
  const { maps } = await loadMapsLibraries();
  const element = document.createElement('div');
  element.className = 'gmap-canvas';
  contar('MAPA');
  const map = new maps.Map(element, {
    center: { lat: mapConfig.center.latitude, lng: mapConfig.center.longitude },
    zoom: mapConfig.zoom,
    minZoom: mapConfig.minZoom,
    maxZoom: mapConfig.maxZoom,
    mapTypeId: 'roadmap',
    tilt: 0,
    // Controles propios (Mapa/Satélite y pantalla completa) ya están en la barra superior
    mapTypeControl: false,
    fullscreenControl: false,
    streetViewControl: false,
    rotateControl: false,
    cameraControl: false,
    zoomControl: true,
    zoomControlOptions: { position: google.maps.ControlPosition.RIGHT_BOTTOM },
    scaleControl: true,
    // Al tocar un negocio del mapa sale su nombre y dirección, en la ventana del propio Google
    clickableIcons: true,
    gestureHandling: 'greedy',
    keyboardShortcuts: true,
  });
  const result: GoogleMapInstance = {
    element,
    map,
    handlers: {},
    placing: null,
    units: new UnitLayer(map, (unit) => result.handlers.onSelect?.(unit)),
    geofences: new GeofenceLayer(
      map,
      (geofence) => result.handlers.onGeofenceChange?.(geofence),
      (index, point) => result.handlers.onDraftVertexMove?.(index, point),
    ),
    history: new HistoryLayer(map),
    mobile: new MobileLayer(map),
    labels: new GeofenceLabelLayer(map),
    placePin: new PlacePinLayer(map, (point) => result.handlers.onPlacePinMove?.(point)),
  };
  map.addListener('click', (event: google.maps.MapMouseEvent) => {
    if (!event.latLng) return;
    if (result.placing) {
      result.handlers.onPickPoint?.({ latitude: event.latLng.lat(), longitude: event.latLng.lng() });
      return;
    }
    result.geofences.closeInfo();
    // `placeId`: tocó un negocio y Google abre su ventana; solo una a la vez
    if ((event as google.maps.IconMouseEvent).placeId) result.units.closePopup();
  });
  map.addListener('mousemove', (event: google.maps.MapMouseEvent) => {
    if (result.placing !== 'polygon' || !event.latLng) return;
    result.geofences.moveDraftCursor({ latitude: event.latLng.lat(), longitude: event.latLng.lng() });
  });
  map.getDiv().addEventListener('mouseleave', () => {
    if (result.placing === 'polygon') result.geofences.moveDraftCursor(null);
  });
  return result;
}
