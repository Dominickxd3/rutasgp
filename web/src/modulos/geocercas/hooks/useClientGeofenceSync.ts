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
 * los celulares). Al abrir la web se cargan; los cambios se guardan al pulsar
 * «Guardar cambios» (mientras se editan, `heldId` las retiene). Las que existían solo en este navegador
 * se suben la primera vez.
 */
export function useClientGeofenceSync(
  geofences: GeofenceRecord[],
  setGeofences: Dispatch<SetStateAction<GeofenceRecord[]>>,
  /** Geocerca abierta en el editor (borrador): no se guarda hasta «Guardar cambios». */
  heldId: string | null = null,
) {
  const [status, setStatus] = useState<ClientGeofenceSyncStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  /** Última versión guardada en el servidor, por id. */
  const synced = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, number>());
  /** Guardados que aún no responde el servidor. */
  const inFlight = useRef(new Map<string, Promise<void>>());
  /** Directorio completo (con las desactivadas); lo usa la pantalla de ubicaciones. */
  const [directory, setDirectory] = useState<DirectoryResponse | null>(null);
  /** Con el script 029, las zonas operativas también se guardan en el servidor. */
  const zonesOnServer = useRef(false);
  const [reloadToken, setReloadToken] = useState(0);
  const reload = useCallback(() => setReloadToken((value) => value + 1), []);

  /** Solo la lista completa: no toca las geocercas del mapa (puede haber una en edición). */
  const refreshDirectory = useCallback(() => {
    fetchLocationsDirectory().then(setDirectory).catch(() => undefined);
  }, []);

  /**
   * Quita una ubicación y la saca al momento de la lista y del mapa. Espera al servidor antes
   * de recargar: si no, la recarga la traería otra vez como activa.
   */
  const remove = useCallback(async (id: string): Promise<void> => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    await inFlight.current.get(id);
    // Una recién dibujada puede no haber llegado al servidor; desactivar algo que no existe no hace nada
    await deleteClientGeofence(id);
    synced.current.delete(id);
    setDirectory((current) => current && { ...current,
      locations: current.locations.map((item) => (item.id === id ? { ...item, active: false } : item)) });
    setGeofences((current) => current.filter((record) => record.id !== id));
    reload();
  }, [setGeofences, reload]);

  // Carga inicial y recargas (tras importar o reactivar)
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchClientGeofences(), fetchLocationsDirectory().catch(() => null)])
      .then(([list, nextDirectory]) => {
        if (cancelled) return;
        // Si el directorio no responde en una recarga, se conserva el anterior (la ficha abierta no se pierde)
        zonesOnServer.current = nextDirectory?.zones ?? zonesOnServer.current;
        if (nextDirectory) setDirectory(nextDirectory);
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
      if (id === heldId) { cancelTimer(id); continue; }
      // Un cliente sin vincular no se guarda: el servidor exige su cliente del ERP
      if (record.purpose !== 'zona' && !record.clienteId) continue;
      const key = clientRecordKey(record);
      if (synced.current.get(id) === key) continue;
      window.clearTimeout(timers.current.get(id));
      setStatus('saving');
      timers.current.set(id, window.setTimeout(() => {
        timers.current.delete(id);
        const saving = saveClientGeofence(record)
          .then(() => {
            // La lista ya la muestra como guardada en el servidor, no como propia de este navegador
            if (!synced.current.has(id)) refreshDirectory();
            synced.current.set(id, key);
            setError(null);
            if (timers.current.size === 0) setStatus('saved');
          })
          .catch((err: unknown) => {
            setError(`No se guardó "${record.name}": ${err instanceof Error ? err.message : 'error'}`);
            setStatus('error');
          })
          .finally(() => { if (inFlight.current.get(id) === saving) inFlight.current.delete(id); });
        inFlight.current.set(id, saving);
      }, SAVE_DELAY_MS));
    }

    for (const id of [...synced.current.keys()]) {
      if (current.has(id) || id === heldId) continue;
      // Borrada o cambiada a otro tipo de zona: se desactiva en el servidor
      synced.current.delete(id);
      window.clearTimeout(timers.current.get(id));
      timers.current.delete(id);
      deleteClientGeofence(id).catch((err: unknown) => {
        setError(`No se pudo quitar una geocerca de cliente: ${err instanceof Error ? err.message : 'error'}`);
        setStatus('error');
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geofences, heldId]);

  /** Un guardado pendiente de la geocerca que se empezó a editar se cancela. */
  function cancelTimer(id: string) {
    if (!timers.current.has(id)) return;
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    if (timers.current.size === 0) setStatus('saved');
  }

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  return useMemo(() => ({ status, error, directory, reload, remove }), [status, error, directory, reload, remove]);
}
