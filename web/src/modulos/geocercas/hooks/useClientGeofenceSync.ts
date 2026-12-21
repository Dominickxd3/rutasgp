import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { GeofenceRecord } from '../tipos/geofence.types';
import {
  clientRecordKey,
  deleteClientGeofence,
  fetchClientGeofences,
  isClientRecord,
  saveClientGeofence,
  toClientRecord,
} from '../servicios/client-geofences.service';
import { fetchLocationsDirectory } from '../servicios/locations.service';
import type { DirectoryResponse } from '../tipos/location.types';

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
  /** Directorio completo (con las desactivadas); lo usa la pantalla de ubicaciones. */
  const [directory, setDirectory] = useState<DirectoryResponse | null>(null);
  /** Con el script 029, las zonas operativas también se guardan en el servidor. */
  const zonesOnServer = useRef(false);
  const [reloadToken, setReloadToken] = useState(0);
  const reload = useCallback(() => setReloadToken((value) => value + 1), []);

  // Carga inicial y recargas (tras importar o reactivar)
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchClientGeofences(), fetchLocationsDirectory().catch(() => null)])
      .then(([list, nextDirectory]) => {
        if (cancelled) return;
        zonesOnServer.current = nextDirectory?.zones ?? false;
        setDirectory(nextDirectory);
        const isServer = (record: GeofenceRecord) => isClientRecord(record, zonesOnServer.current);
        const server = list.map(toClientRecord);
        const serverIds = new Set(server.map((record) => record.id));
        server.forEach((record) => synced.current.set(record.id, clientRecordKey(record)));
        setGeofences((current) => [
          ...current.filter((record) => !isServer(record) && !serverIds.has(record.id)),
          ...server,
          // Solo en este navegador: se suben en el siguiente paso (si no es una desactivada)
          ...current.filter((record) => isServer(record) && !serverIds.has(record.id)
            && !nextDirectory?.locations.some((location) => location.id === record.id)),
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
  }, [setGeofences, reloadToken]);

  // Guardar cambios
  useEffect(() => {
    if (!loaded.current) return;
    const current = new Map(geofences.filter((record) => isClientRecord(record, zonesOnServer.current))
      .map((record) => [record.id, record]));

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

  return useMemo(() => ({ status, error, directory, reload }), [status, error, directory, reload]);
}
