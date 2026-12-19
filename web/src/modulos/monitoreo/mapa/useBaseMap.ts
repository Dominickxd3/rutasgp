import type { ErrorEvent, Map as MapLibreMap } from 'maplibre-gl';
import { useCallback, useEffect, useRef } from 'react';

import { fetchGoogleAttribution, googleTilesUrl } from '../servicios/map-providers.service';
import type { MapProviderId } from '../tipos/map-provider.types';
import { GoogleAttributionControl } from './google-attribution.control';

const GOOGLE_ID = 'google-base';
const ATTRIBUTION_DELAY_MS = 400;

interface BaseMap {
  map: MapLibreMap;
  /** Capas del estilo de OpenStreetMap, para ocultarlas cuando el fondo es de Google. */
  osmLayerIds: Set<string>;
  attribution: GoogleAttributionControl;
}

function applyProvider({ map, osmLayerIds }: BaseMap, provider: MapProviderId): void {
  if (map.getLayer(GOOGLE_ID)) map.removeLayer(GOOGLE_ID);
  if (map.getSource(GOOGLE_ID)) map.removeSource(GOOGLE_ID);
  const google = provider !== 'osm';
  if (google) {
    // Debajo de rutas, geocercas y camiones, que no se vuelven a crear.
    const firstOwnLayer = map.getStyle().layers.find((layer) => !osmLayerIds.has(layer.id))?.id;
    map.addSource(GOOGLE_ID, { type: 'raster', tiles: [googleTilesUrl(provider)], tileSize: 256, maxzoom: 22 });
    map.addLayer({ id: GOOGLE_ID, type: 'raster', source: GOOGLE_ID }, firstOwnLayer);
  }
  for (const id of osmLayerIds) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', google ? 'none' : 'visible');
  }
}

/** Cambia el fondo del mapa sin recrearlo y avisa si Google deja de responder. */
export function useBaseMap(provider: MapProviderId, onFailure?: () => void) {
  const baseRef = useRef<BaseMap | null>(null);
  const providerRef = useRef(provider);
  const onFailureRef = useRef(onFailure);
  providerRef.current = provider;
  onFailureRef.current = onFailure;
  const refreshRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!baseRef.current) return;
    applyProvider(baseRef.current, provider);
    refreshRef.current?.();
  }, [provider]);

  /** Se llama al cargar el mapa, antes de añadir las capas propias. */
  return useCallback((map: MapLibreMap): void => {
    const hidden = new Set(map.getStyle().layers.filter((layer) => layer.layout?.visibility === 'none').map((layer) => layer.id));
    const base: BaseMap = {
      map,
      osmLayerIds: new Set(map.getStyle().layers.map((layer) => layer.id).filter((id) => !hidden.has(id))),
      attribution: new GoogleAttributionControl(),
    };
    baseRef.current = base;
    map.addControl(base.attribution, 'bottom-right');

    let timer: number | undefined;
    let request: AbortController | undefined;
    const refreshAttribution = (): void => {
      window.clearTimeout(timer);
      request?.abort();
      const current = providerRef.current;
      if (current === 'osm') {
        base.attribution.show(null);
        return;
      }
      base.attribution.show('');
      timer = window.setTimeout(() => {
        const bounds = map.getBounds();
        request = new AbortController();
        fetchGoogleAttribution(current, {
          zoom: Math.round(map.getZoom()),
          north: bounds.getNorth(), south: bounds.getSouth(), east: bounds.getEast(), west: bounds.getWest(),
        }, request.signal)
          .then((copyright) => { if (providerRef.current === current) base.attribution.show(copyright); })
          .catch(() => undefined); // queda el texto «Google Maps»; si Google cayó, lo detectan las imágenes
      }, ATTRIBUTION_DELAY_MS);
    };
    refreshRef.current = refreshAttribution;

    const handleError = (event: ErrorEvent & { sourceId?: string }): void => {
      if (event.sourceId !== GOOGLE_ID) {
        console.error(event.error);
        return;
      }
      // 404 = zona sin imagen; cualquier otra falla devuelve el mapa a OpenStreetMap.
      if ((event.error as { status?: number }).status !== 404) onFailureRef.current?.();
    };
    map.on('moveend', refreshAttribution);
    map.on('error', handleError);
    map.once('remove', () => {
      window.clearTimeout(timer);
      request?.abort();
      baseRef.current = null;
      refreshRef.current = null;
    });

    applyProvider(base, providerRef.current);
    refreshAttribution();
  }, []);
}
