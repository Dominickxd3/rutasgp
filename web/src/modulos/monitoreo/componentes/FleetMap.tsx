import { forwardRef } from 'react';
import { useFleetMap } from '../mapa/useFleetMap';
import type { FleetMapHandle, FleetMapProps } from '../mapa/map.types';
export type { FleetMapHandle } from '../mapa/map.types';
export const FleetMap = forwardRef<FleetMapHandle, FleetMapProps>(
  function FleetMap(props, ref) {
    const containerRef = useFleetMap(props, ref);
    return (
      <div
        className="fleet-map"
        ref={containerRef}
        aria-label="Mapa de posiciones de la flota"
      />
    );
  },
);
