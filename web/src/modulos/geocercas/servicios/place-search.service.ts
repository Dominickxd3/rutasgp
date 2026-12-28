import { contando } from '../../../compartido/mapas/consumo';
import { loadPlacesLibrary } from '../../../compartido/mapas/google-loader';

import type { Lugar } from '../tipos/geofence.types';
import type { LatLng } from '../../../utilidades/geo';
import { direccionCercana, type DireccionCercana } from '../utilidades/direccion-cercana';
import { lugarDeGoogle } from '../utilidades/lugar-google';

export { placeErrorText } from '../utilidades/place-errors';

export interface PlaceResult {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  lugar: Lugar;
}

/** Centro de Lima: los resultados se priorizan cerca de la operación (no se excluye el resto). */
const LIMA_BIAS = { center: { lat: -12.0464, lng: -77.0428 }, radius: 50_000 };
const MAX_RESULTS = 5;

/**
 * Búsqueda de texto en Google Places (API nueva). Se llama solo al pulsar Enter o
 * «Buscar», nunca mientras se escribe, y pide solo nombre, dirección (con sus partes) y coordenadas.
 */
export async function searchPlaces(query: string): Promise<PlaceResult[]> {
  const text = query.trim();
  if (text.length < 3) return [];
  const { Place } = await loadPlacesLibrary();
  const { places } = await contando('TEXTO', Place.searchByText({
    textQuery: text,
    fields: ['id', 'displayName', 'formattedAddress', 'addressComponents', 'location'],
    locationBias: LIMA_BIAS,
    maxResultCount: MAX_RESULTS,
    language: 'es',
    region: 'pe',
  }));
  return places.flatMap((place) => {
    const location = place.location;
    if (!location) return [];
    return [{
      id: place.id,
      name: place.displayName ?? 'Lugar sin nombre',
      address: place.formattedAddress ?? '',
      latitude: location.lat(),
      longitude: location.lng(),
      lugar: lugarDeGoogle(place.addressComponents ?? []),
    }];
  });
}

/** Radio en el que se busca una calle conocida alrededor de la geocerca. */
const NEARBY_RADIUS = 150;

/** Dirección aproximada de un punto, según los lugares de Google más cercanos. */
export async function addressNear(point: LatLng): Promise<DireccionCercana | null> {
  const { Place, SearchNearbyRankPreference } = await loadPlacesLibrary();
  const { places } = await contando('CERCANAS', Place.searchNearby({
    fields: ['addressComponents'],
    locationRestriction: { center: { lat: point.latitude, lng: point.longitude }, radius: NEARBY_RADIUS },
    maxResultCount: MAX_RESULTS,
    rankPreference: SearchNearbyRankPreference.DISTANCE,
    language: 'es',
    region: 'pe',
  }));
  return direccionCercana(places.map((place) => place.addressComponents ?? []));
}
