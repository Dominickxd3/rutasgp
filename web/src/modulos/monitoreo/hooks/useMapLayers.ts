import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  availableLayers, countVisible, resolveLayers, type MapLayerId, type MapLayers, type MapModule,
} from '../utilidades/map-layers';

const STORAGE_KEY = 'mapa.capas.v1';

type Saved = Partial<Record<MapModule, Partial<Record<MapLayerId, boolean>>>>;

function readSaved(): Saved {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const value = raw ? JSON.parse(raw) as unknown : null;
    return value && typeof value === 'object' ? value as Saved : {};
  } catch {
    return {};
  }
}

/** Capas visibles del módulo actual; cada módulo recuerda las suyas en este navegador. */
export function useMapLayers(module: MapModule) {
  const [saved, setSaved] = useState<Saved>(readSaved);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch { /* sin almacenamiento */ }
  }, [saved]);

  const layers: MapLayers = useMemo(() => resolveLayers(module, saved[module]), [module, saved]);
  const toggle = useCallback((id: MapLayerId) => {
    setSaved((current) => {
      const now = resolveLayers(module, current[module]);
      return { ...current, [module]: { ...current[module], [id]: !now[id] } };
    });
  }, [module]);
  const reset = useCallback(() => setSaved((current) => ({ ...current, [module]: {} })), [module]);

  return useMemo(() => ({
    layers, toggle, reset, available: availableLayers(module), visible: countVisible(module, layers),
  }), [layers, toggle, reset, module]);
}
