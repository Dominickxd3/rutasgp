import { useMemo } from 'react';

import { useAppState } from '../../../contexto/AppStateContext';
import { locateUnits, type UnitPlace } from '../utilidades/unit-location.utils';

/** Ubicación actual de cada vehículo (sede, cliente, zona o fuera de sede). */
export function useUnitPlaces(): Map<string, UnitPlace> {
  const { units, geofences } = useAppState();
  return useMemo(() => locateUnits(units, geofences), [units, geofences]);
}
