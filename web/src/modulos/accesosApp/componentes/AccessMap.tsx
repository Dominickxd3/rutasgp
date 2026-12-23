import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import { hasGoogleMapsKey, onGoogleMapsFailure } from '../../../compartido/mapas/google-loader';
import type { Geofence } from '../../geocercas/tipos/geofence.types';
import type { AccessLocation } from '../servicios/access.service';
import { getAuditMap } from '../utilidades/access-google-map';

const AccessBasicMap = lazy(() => import('./AccessBasicMap').then((module) => ({ default: module.AccessBasicMap })));

interface Props {
  location: AccessLocation;
  label: string;
  /** Geocerca que se dibuja junto al punto. */
  area?: Geofence | null;
}

/** Mapa de Google con el punto del evento y su margen de error; si Google no está disponible, el mapa básico. */
export function AccessMap({ location, label, area = null }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [basic, setBasic] = useState(!hasGoogleMapsKey());

  useEffect(() => {
    if (basic) return undefined;
    let active = true;
    const stop = onGoogleMapsFailure(() => { if (active) setBasic(true); });
    getAuditMap().then((map) => {
      if (!active || !container.current) return;
      container.current.appendChild(map.element);
      map.show(location, area);
    }, () => { if (active) setBasic(true); });
    return () => { active = false; stop(); };
  }, [basic, location, area]);

  if (basic) {
    return <Suspense fallback={<div className="accesos__map" />}><AccessBasicMap location={location} label={label} area={area} /></Suspense>;
  }
  return <div ref={container} className="accesos__map" role="region" aria-label={label} />;
}
