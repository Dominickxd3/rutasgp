import { forwardRef } from 'react';
import { useFleetMap } from '../mapa/useFleetMap';
import { useGoogleFleetMap } from '../mapa/google/useGoogleFleetMap';
import { hasGoogleMapsKey } from '../../../compartido/mapas/google-loader';
import '../mapa/google/google-map.scss';
import type { FleetMapHandle, FleetMapProps } from '../mapa/map.types';
export type { FleetMapHandle } from '../mapa/map.types';

/**
 * Google Maps es el mapa de la aplicación. El mapa anterior (MapLibre) se conserva
 * solo como respaldo cuando no hay clave configurada, hasta validar la migración.
 */
export const USE_GOOGLE_MAPS = hasGoogleMapsKey();
const useMapEngine = USE_GOOGLE_MAPS ? useGoogleFleetMap : useFleetMap;

export const FleetMap = forwardRef<FleetMapHandle, FleetMapProps>(
  function FleetMap(props, ref) {
    const containerRef = useMapEngine(props, ref);
    return (
      <div
        className={`fleet-map${USE_GOOGLE_MAPS ? ' fleet-map--google' : ''}`}
        ref={containerRef}
        aria-label="Mapa de posiciones de la flota"
      />
    );
  },
);
