import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

import type { GeofenceRecord } from '../tipos/geofence.types';
import { savedGeofences, type GeofenceDraft } from '../utilidades/saved-geofences';

/**
 * Edición en borrador de una geocerca: mientras está abierta en el editor, sus cambios
 * (forma, radio, nombre) se ven en el mapa pero NO se guardan en el servidor. Se guardan
 * solo con «Guardar cambios» (commit); al salir sin guardar se vuelve a la versión original.
 */
export function useGeofenceDraft(
  geofences: GeofenceRecord[],
  setGeofences: Dispatch<SetStateAction<GeofenceRecord[]>>,
) {
  const [draft, setDraft] = useState<GeofenceDraft | null>(null);
  const geofencesRef = useRef(geofences);
  geofencesRef.current = geofences;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Una geocerca recién activada llega del servidor un momento después: ahí se toma su original
  useEffect(() => {
    if (!draft || draft.original !== undefined) return;
    const record = geofences.find((item) => item.id === draft.id);
    if (record) setDraft({ id: draft.id, original: record });
  }, [draft, geofences]);

  const begin = useCallback((id: string, isNew = false) => {
    setDraft((current) => (current?.id === id ? current
      : { id, original: isNew ? null : geofencesRef.current.find((item) => item.id === id) }));
  }, []);

  /** Guardar cambios: la sincronización con el servidor vuelve a tomar esta geocerca. */
  const commit = useCallback(() => setDraft(null), []);

  /** Otra persona guardó la que está abierta: al descartar vuelve su versión, no la anterior. */
  const rebase = useCallback((record: GeofenceRecord) => {
    setDraft((current) => (current?.id === record.id && current.original ? { ...current, original: record } : current));
  }, []);

  /** Salir sin guardar: vuelve la versión original (una nueva se quita). */
  const discard = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    if (current.original === null) {
      setGeofences((list) => list.filter((item) => item.id !== current.id));
    } else if (current.original) {
      const original = current.original;
      setGeofences((list) => list.map((item) => (item.id === current.id ? original : item)));
    }
    setDraft(null);
  }, [setGeofences]);

  const saved = useMemo(() => savedGeofences(geofences, draft), [geofences, draft]);
  const record = draft ? geofences.find((item) => item.id === draft.id) : undefined;
  const dirty = Boolean(draft && record
    && (draft.original === null || (draft.original !== undefined && JSON.stringify(record) !== JSON.stringify(draft.original))));

  return useMemo(() => ({
    /** Geocerca en borrador: la sincronización no la guarda mientras tanto. */
    id: draft?.id ?? null,
    isNew: draft?.original === null,
    dirty,
    /** Geocercas sin los cambios del borrador. */
    saved,
    begin,
    commit,
    discard,
    rebase,
  }), [draft, dirty, saved, begin, commit, discard, rebase]);
}
