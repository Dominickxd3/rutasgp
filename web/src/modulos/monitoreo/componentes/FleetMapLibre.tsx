import { forwardRef } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';

import type { FleetMapHandle, FleetMapProps } from '../mapa/map.types';
import { useFleetMap } from '../mapa/useFleetMap';

/** Mapa de respaldo (MapLibre). Pesa cerca de 1 MB: se descarga solo si no hay clave de Google. */
export const FleetMapLibre = forwardRef<FleetMapHandle, FleetMapProps>(
  function FleetMapLibre(props, ref) {
    return <div className="fleet-map" ref={useFleetMap(props, ref)} aria-label="Mapa de posiciones de la flota" />;
  },
);
