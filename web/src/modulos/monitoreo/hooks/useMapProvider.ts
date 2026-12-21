import { useCallback, useEffect, useState } from 'react';

import { FAILURE_TEXT, hasGoogleMapsKey, onGoogleMapsFailure } from '../../../compartido/mapas/google-loader';
import { fetchMapProviders } from '../servicios/map-providers.service';
import type { MapProvider, MapProviderId } from '../tipos/map-provider.types';

const STORAGE_KEY = 'rutas.mapa';
const ONLY_OSM: MapProvider[] = [{ id: 'osm', available: true, reason: null }];
/** Con Google Maps JavaScript API ambos modos son la misma instancia del mapa. */
const GOOGLE_MODES: MapProvider[] = [
  { id: 'google', available: true, reason: null },
  { id: 'google-satellite', available: true, reason: null },
];
const GOOGLE = hasGoogleMapsKey();

function savedProvider(): MapProviderId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'google-satellite') return saved;
    return saved === 'google' || GOOGLE ? 'google' : 'osm';
  } catch {
    return GOOGLE ? 'google' : 'osm';
  }
}

/** Modo del mapa (Mapa o Satélite) y avisos cuando Google rechaza la clave o agota la cuota. */
export function useMapProvider() {
  const [providers, setProviders] = useState<MapProvider[]>(GOOGLE ? GOOGLE_MODES : ONLY_OSM);
  const [wanted, setWanted] = useState<MapProviderId>(savedProvider);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
    if (GOOGLE) return; // el mapa anterior consultaba a la API qué mapas había; Google no lo necesita
    try {
      setProviders(await fetchMapProviders(signal));
    } catch {
      if (!signal?.aborted) setProviders(ONLY_OSM);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  useEffect(() => (GOOGLE ? onGoogleMapsFailure((failure) => setNotice(FAILURE_TEXT[failure])) : undefined), []);

  const select = useCallback((id: MapProviderId) => {
    setNotice(null);
    setWanted(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // Sin almacenamiento la elección dura hasta recargar la página.
    }
  }, []);

  const handleFailure = useCallback(() => {
    if (GOOGLE) {
      setNotice(FAILURE_TEXT['sin-conexion']);
      return;
    }
    setWanted('osm');
    setNotice('Google Maps no respondió. Se muestra OpenStreetMap.');
    void reload();
  }, [reload]);

  const fallback: MapProviderId = GOOGLE ? 'google' : 'osm';
  const provider = providers.some((item) => item.id === wanted && item.available) ? wanted : fallback;
  return { provider, providers, notice, select, handleFailure, dismissNotice: () => setNotice(null) };
}
