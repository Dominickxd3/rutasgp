import type { LatLng } from '../../../utilidades/geo';
import type { LocationCategoryFilter } from '../utilidades/locations.utils';

/** Pedido del mapa a la pantalla de ubicaciones: abrir una ficha o Estilos del mapa. */
export type LocationMapRequest = ({ kind: 'open'; id: string } | { kind: 'styles' }) & { at: number };

/** Lugar elegido en el buscador: marcador provisional, aún sin geocerca. */
export interface PlacePin {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  /** Posiciones anteriores si se movió el marcador; la primera es el punto de Google. */
  previous: LatLng[];
}

/**
 * Lo que comparten la pantalla de ubicaciones y el mapa (los arma AppLayout):
 * el filtro de clasificación (tabla y leyenda) y los toques sobre el mapa.
 */
export interface LocationsMapBridge {
  category: LocationCategoryFilter;
  setCategory: (category: LocationCategoryFilter) => void;
  request: LocationMapRequest | null;
  send: (request: { kind: 'open'; id: string } | { kind: 'styles' }) => void;
  clear: () => void;
  place: PlacePin | null;
  setPlace: (place: PlacePin | null) => void;
}
