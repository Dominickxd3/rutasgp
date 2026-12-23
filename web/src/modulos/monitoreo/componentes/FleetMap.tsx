import { forwardRef, lazy, Suspense } from 'react';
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
const FleetMapLibre = lazy(() => import('./FleetMapLibre').then((module) => ({ default: module.FleetMapLibre })));

const GoogleFleetMap = forwardRef<FleetMapHandle, FleetMapProps>(
  function GoogleFleetMap(props, ref) {
    return (
      <div className="fleet-map fleet-map--google" ref={useGoogleFleetMap(props, ref)}
        aria-label="Mapa de posiciones de la flota" />
    );
  },
);

export const FleetMap = forwardRef<FleetMapHandle, FleetMapProps>(
  function FleetMap(props, ref) {
    if (USE_GOOGLE_MAPS) return <GoogleFleetMap {...props} ref={ref} />;
    return <Suspense fallback={<div className="fleet-map" />}><FleetMapLibre {...props} ref={ref} /></Suspense>;
  },
);
