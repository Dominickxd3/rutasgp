import { useEffect, useState } from 'react';

import { fetchLocationActivity, fetchLocationAudit } from '../servicios/locations.service';
import type { AuditEntry, LocationRow, ZoneVisit } from '../tipos/location.types';

/** Hoy en Lima (UTC-5), AAAA-MM-DD. */
export function limaToday(now = new Date()): string {
  return new Date(now.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}

/** Actividad del día y cambios registrados de la ubicación abierta en la ficha. */
export function useLocationDetail(location: LocationRow | null, date: string) {
  const [visits, setVisits] = useState<ZoneVisit[] | null>(null);
  const [audit, setAudit] = useState<{ available: boolean; entries: AuditEntry[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Solo las guardadas en el servidor tienen actividad y auditoría
  const id = location?.storage === 'servidor' ? location.id : null;
  const auditable = location?.storage === 'servidor' && location.kind !== 'sede';

  useEffect(() => {
    setVisits(null);
    setError(null);
    if (!id) return;
    const controller = new AbortController();
    fetchLocationActivity(id, date, controller.signal)
      .then((result) => setVisits(result.visits))
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'No se pudo cargar la actividad.');
      });
    return () => controller.abort();
  }, [id, date]);

  useEffect(() => {
    setAudit(null);
    if (!id || !auditable) return;
    const controller = new AbortController();
    fetchLocationAudit(id, controller.signal).then(setAudit).catch(() => {
      if (!controller.signal.aborted) setAudit({ available: false, entries: [] });
    });
    return () => controller.abort();
  }, [id, auditable, location?.updatedAt]);

  return { visits, audit, error };
}
