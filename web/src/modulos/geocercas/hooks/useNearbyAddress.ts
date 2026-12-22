import { useEffect, useRef, useState } from 'react';

import { averagePoint } from '../../../utilidades/geo';
import { addressNear, placeErrorText } from '../servicios/place-search.service';
import type { LocationRow } from '../tipos/location.types';
import type { DireccionCercana } from '../utilidades/direccion-cercana';

/**
 * Dirección del punto donde está la geocerca. Si aún no tiene una, se pide sola una vez al abrir
 * el editor; después, solo con el botón. `onFound` recibe si fue automática.
 */
export function useNearbyAddress(geometry: LocationRow['geometry'] | null, missing: boolean,
  onFound: (found: DireccionCercana, automatic: boolean) => void) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'found'>('idle');
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(false);

  const take = async (automatic = false) => {
    const point = !geometry ? null : geometry.shape === 'circle' ? geometry : averagePoint(geometry.vertices);
    if (!point || status === 'loading') return;
    setStatus('loading');
    setError(null);
    try {
      const found = await addressNear(point);
      if (found) onFound(found, automatic);
      else setError('Google no tiene una calle conocida cerca de este punto. Escríbela a mano.');
      setStatus(found ? 'found' : 'idle');
    } catch (reason) {
      setError(placeErrorText(reason));
      setStatus('idle');
    }
  };

  const ready = geometry !== null && missing;
  useEffect(() => {
    if (!ready || asked.current) return;
    asked.current = true;
    void take(true);
  // Una sola vez por geocerca abierta: mover la forma no vuelve a consultar a Google
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return { status, error, take: () => void take() };
}
