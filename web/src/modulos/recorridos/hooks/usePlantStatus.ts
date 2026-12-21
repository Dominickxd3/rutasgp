import { useEffect, useState } from 'react';

import { fetchPlantMovements } from '../../geocercas/servicios/plant-movements.service';
import type { PlantMovement } from '../../geocercas/tipos/plant-movement.types';

const REFRESH_MS = 30_000;
const DAY_MS = 86_400_000;

/**
 * Dónde está cada camión respecto a la geocerca de planta en el día elegido
 * (hoy: ahora; un día pasado: al final de ese día). Se actualiza cada 30 s si es hoy.
 * Si la consulta falla, devuelve una lista vacía y los recorridos deciden el estado.
 */
export function usePlantStatus(date: string): { movements: PlantMovement[]; loading: boolean; error: string | null } {
  const [movements, setMovements] = useState<PlantMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const start = Date.parse(`${date}T00:00:00-05:00`);

  useEffect(() => {
    setMovements([]);
    setError(null);
    if (Number.isNaN(start) || start > Date.now()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const controller = new AbortController();
    const load = async () => {
      try {
        const end = Math.min(Date.now(), start + DAY_MS - 1);
        setMovements(await fetchPlantMovements(new Date(start), new Date(end), controller.signal));
        setError(null);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'No se pudo leer la planta.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    const timer = Date.now() < start + DAY_MS ? window.setInterval(() => void load(), REFRESH_MS) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [start]);

  return { movements, loading, error };
}
