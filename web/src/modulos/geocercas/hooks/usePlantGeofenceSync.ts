import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { GeofenceRecord } from '../tipos/geofence.types';
import {
  fetchPlantGeofences,
  plantRecordKey,
  savePlantGeofence,
  toPlantRecord,
  type PlantGeofenceDto,
} from '../servicios/plant-geofences.service';

const SAVE_DELAY_MS = 1_000;

export type PlantGeofenceSyncStatus = 'loading' | 'saved' | 'saving' | 'error';

/**
 * Geocercas de sede (dbo.GPS_Geocercas): definen las salidas y retornos de los camiones.
 * Al abrir la web se cargan del servidor y reemplazan a las copias del navegador; cada
 * cambio de nombre o forma se guarda al pulsar «Guardar cambios» (`heldId` lo retiene mientras se edita).
 * Si el servidor no responde, quedan las del navegador y no se pueden editar.
 */
export function usePlantGeofenceSync(
  geofences: GeofenceRecord[],
  setGeofences: Dispatch<SetStateAction<GeofenceRecord[]>>,
  /** Geocerca abierta en el editor (borrador): no se guarda hasta «Guardar cambios». */
  heldId: string | null = null,
) {
  const [status, setStatus] = useState<PlantGeofenceSyncStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  /** Todas las de sede del servidor, activas e inactivas (directorio de ubicaciones). */
  const [plants, setPlants] = useState<PlantGeofenceDto[] | null>(null);
  const loaded = useRef(false);
  const synced = useRef(new Map<string, string>());
  const timers = useRef(new Map<string, number>());
  const [reloadToken, setReloadToken] = useState(0);
  const reload = useCallback(() => setReloadToken((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    fetchPlantGeofences()
      .then((list) => {
        if (cancelled) return;
        setPlants(list);
        setGeofences((current) => {
          const active = list.filter((item) => item.active).map((item) => toPlantRecord(item));
          active.forEach((record) => synced.current.set(record.id, plantRecordKey(record)));
          const plantIds = new Set(list.map((item) => item.id));
          // Las de sede del navegador que ya no existen o están inactivas en el servidor se quitan
          return [...active, ...current.filter((record) => !record.sedeNombre && !plantIds.has(record.id))];
        });
        loaded.current = true;
        setError(null);
        setStatus('saved');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las geocercas de sede.');
        setStatus('error');
      });
    return () => { cancelled = true; };
  }, [setGeofences, reloadToken]);

  // Guardar cambios de nombre o forma
  useEffect(() => {
    if (!loaded.current) return;
    for (const record of geofences) {
      if (!record.sedeNombre || !record.sedeId) continue;
      if (record.id === heldId) {
        // Un guardado pendiente de la que se empezó a editar se cancela
        if (timers.current.has(record.id)) {
          window.clearTimeout(timers.current.get(record.id));
          timers.current.delete(record.id);
          if (timers.current.size === 0) setStatus('saved');
        }
        continue;
      }
      const key = plantRecordKey(record);
      if (synced.current.get(record.id) === key) continue;
      window.clearTimeout(timers.current.get(record.id));
      setStatus('saving');
      timers.current.set(record.id, window.setTimeout(() => {
        timers.current.delete(record.id);
        savePlantGeofence(record)
          .then((saved) => {
            synced.current.set(record.id, key);
            setPlants((current) => current?.map((item) => (item.id === saved.id ? saved : item)) ?? current);
            setError(null);
            if (timers.current.size === 0) setStatus('saved');
          })
          .catch((err: unknown) => {
            setError(`No se guardó "${record.name}": ${err instanceof Error ? err.message : 'error'}`);
            setStatus('error');
          });
      }, SAVE_DELAY_MS));
    }
  }, [geofences, heldId]);

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);

  return useMemo(() => ({ status, error, plants, reload, editable: plants !== null }),
    [status, error, plants, reload]);
}
