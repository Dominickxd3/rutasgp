import { useCallback, useEffect, useState } from 'react';

import { fetchMapProviders } from '../servicios/map-providers.service';
import type { MapProvider, MapProviderId } from '../tipos/map-provider.types';

const STORAGE_KEY = 'rutas.mapa';
const ONLY_OSM: MapProvider[] = [{ id: 'osm', available: true, reason: null }];

function savedProvider(): MapProviderId {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'google' || saved === 'google-satellite' ? saved : 'osm';
  } catch {
    return 'osm';
  }
}

/** Mapa elegido. Vuelve a OpenStreetMap si el elegido no está disponible o falla. */
export function useMapProvider() {
  const [providers, setProviders] = useState<MapProvider[]>(ONLY_OSM);
  const [wanted, setWanted] = useState<MapProviderId>(savedProvider);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async (signal?: AbortSignal) => {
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
    setWanted('osm');
    setNotice('Google Maps no respondió. Se muestra OpenStreetMap.');
    void reload();
  }, [reload]);

  const provider = providers.some((item) => item.id === wanted && item.available) ? wanted : 'osm';
  return { provider, providers, notice, select, handleFailure, dismissNotice: () => setNotice(null) };
}
