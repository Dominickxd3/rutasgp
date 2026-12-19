import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { GeofenceRecord } from '../tipos/geofence.types';
import {
  clientRecordKey,
  deleteClientGeofence,
  fetchClientGeofences,
  isClientRecord,
  saveClientGeofence,
  toClientRecord,
} from '../servicios/client-geofences.service';

const SAVE_DELAY_MS = 1_000;

export type ClientGeofenceSyncStatus = 'loading' | 'saved' | 'saving' | 'error';

/**
 * Las geocercas de clientes viven en el servidor (las ven todos los usuarios y
 * los celulares). Al abrir la web se cargan; cada cambio se guarda solo, un
 * segundo después de dejar de editar. Las que existían solo en este navegador
 * se suben la primera vez.
 */
export function useClientGeofenceSync(
  geofences: GeofenceRecord[],
  setGeofences: Dispatch<SetStateAction<GeofenceRecord[]>>,
) {
  const [status, setStatus] = useState<ClientGeofenceSyncStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  /** Última versión guardada en el servidor, por id. */
  const synced = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, number>());

  // Carga inicial
  useEffect(() => {
    let cancelled = false;
    fetchClientGeofences()
      .then((list) => {
        if (cancelled) return;
        const server = list.map(toClientRecord);
        const serverIds = new Set(server.map((record) => record.id));
        server.forEach((record) => synced.current.set(record.id, clientRecordKey(record)));
        setGeofences((current) => [
          ...current.filter((record) => !isClientRecord(record)),
          ...server,
          // Solo en este navegador: se suben en el siguiente paso
          ...current.filter((record) => isClientRecord(record) && !serverIds.has(record.id)),
        ]);
        loaded.current = true;
        setStatus('saved');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las geocercas de clientes.');
        setStatus('error');
      });
    return () => { cancelled = true; };
  }, [setGeofences]);

  // Guardar cambios
  useEffect(() => {
    if (!loaded.current) return;
    const current = new Map(geofences.filter(isClientRecord).map((record) => [record.id, record]));

    for (const [id, record] of current) {
      const key = clientRecordKey(record);
      if (synced.current.get(id) === key) continue;
      window.clearTimeout(timers.current.get(id));
      setStatus('saving');
      timers.current.set(id, window.setTimeout(() => {
        timers.current.delete(id);
        saveClientGeofence(record)
          .then(() => {
            synced.current.set(id, key);
            setError(null);
            if (timers.current.size === 0) setStatus('saved');
          })
          .catch((err: unknown) => {
            setError(`No se guardó "${record.name}": ${err instanceof Error ? err.message : 'error'}`);
            setStatus('error');
          });
      }, SAVE_DELAY_MS));
    }

    for (const id of [...synced.current.keys()]) {
      if (current.has(id)) continue;
      // Borrada o cambiada a otro tipo de zona: se desactiva en el servidor
      synced.current.delete(id);
      window.clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      deleteClientGeofence(id).catch((err: unknown) => {
        setError(`No se pudo quitar una geocerca de cliente: ${err instanceof Error ? err.message : 'error'}`);
        setStatus('error');
      });
    }
  }, [geofences]);

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  return useMemo(() => ({ status, error }), [status, error]);
}
