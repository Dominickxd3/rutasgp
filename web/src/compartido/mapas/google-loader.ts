import { importLibrary, setOptions } from '@googlemaps/js-api-loader';

import { contar } from './consumo';

/**
 * Carga única de Google Maps JavaScript API. La clave nunca se escribe en la consola.
 * - Producción: /config-mapa.js del servidor (window.__GP_MAPA__), fuera del repositorio.
 * - Desarrollo: VITE_GOOGLE_MAPS_API_KEY en web/.env.development.local (el build no la lee).
 * Solo se piden las librerías «maps» y «marker»; «places» se carga aparte y solo en Geocercas.
 */
declare global {
  interface Window { __GP_MAPA__?: { googleMapsKey?: string } }
}
const apiKey = (window.__GP_MAPA__?.googleMapsKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

export type GoogleMapsFailure = 'sin-clave' | 'clave-rechazada' | 'sin-conexion';

let configured = false;
let failureListeners: Array<(failure: GoogleMapsFailure) => void> = [];

export function hasGoogleMapsKey(): boolean {
  return apiKey.length > 0;
}

/** Avisa cuando Google rechaza la clave o se agota la cuota (callback oficial gm_authFailure). */
export function onGoogleMapsFailure(listener: (failure: GoogleMapsFailure) => void): () => void {
  failureListeners.push(listener);
  return () => { failureListeners = failureListeners.filter((item) => item !== listener); };
}

function notify(failure: GoogleMapsFailure): void {
  failureListeners.forEach((listener) => listener(failure));
}

function configure(): void {
  if (configured) return;
  configured = true;
  (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
    contar('MAPA', true);
    notify('clave-rechazada');
  };
  setOptions({ key: apiKey, v: 'weekly', language: 'es', region: 'PE' });
}

/** Librerías del mapa. La promesa se comparte: el script se descarga una sola vez. */
export async function loadMapsLibraries(): Promise<{ maps: google.maps.MapsLibrary; marker: google.maps.MarkerLibrary }> {
  if (!hasGoogleMapsKey()) {
    notify('sin-clave');
    throw new Error('Falta la clave de Google Maps.');
  }
  configure();
  try {
    const [maps, marker] = await Promise.all([importLibrary('maps'), importLibrary('marker')]);
    return { maps, marker };
  } catch (error) {
    notify('sin-conexion');
    throw error;
  }
}

/** Places solo se descarga cuando alguien busca un lugar en Geocercas. */
export async function loadPlacesLibrary(): Promise<google.maps.PlacesLibrary> {
  configure();
  return importLibrary('places');
}

export const FAILURE_TEXT: Record<GoogleMapsFailure, string> = {
  'sin-clave': 'Falta configurar la clave de Google Maps (config-mapa.js en el servidor).',
  'clave-rechazada': 'Google Maps rechazó la clave o se alcanzó la cuota del día. Los datos siguen actualizándose; el mapa base volverá cuando Google lo permita.',
  'sin-conexion': 'No se pudo descargar Google Maps. Revisa la conexión a internet y recarga la página.',
};
