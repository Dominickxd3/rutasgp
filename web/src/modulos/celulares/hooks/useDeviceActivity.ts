import { useEffect, useState } from 'react';

import { fetchDeviceActivity, type DeviceActivity } from '../servicios/mobile-devices.service';

interface ActivityState { activity: DeviceActivity | null; error: string | null }
const PENDING: ActivityState = { activity: null, error: null };

/** Asignaciones y avisos de un celular. `version` cambia cuando se le asigna o quita un vehículo. */
export function useDeviceActivity(deviceId: string, version: string): ActivityState {
  const [state, setState] = useState<ActivityState>(PENDING);
  useEffect(() => {
    const controller = new AbortController();
    fetchDeviceActivity(deviceId, controller.signal)
      .then((activity) => setState({ activity, error: null }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({ activity: null, error: error instanceof Error ? error.message : 'No se pudo cargar la actividad.' });
      });
    return () => controller.abort();
  }, [deviceId, version]);
  return state;
}
