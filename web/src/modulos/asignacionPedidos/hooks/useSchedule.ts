import { useCallback, useEffect, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { fetchSchedule } from '../servicios/schedule.service';
import type { Schedule } from '../tipos/schedule.types';

/** Las salidas las detecta el GPS cada minuto: leer más seguido no trae nada nuevo. */
const REFRESH_MS = 30_000;

/** Orden de despacho de un día; se vuelve a leer sola y cuando otra persona la cambia. */
export function useSchedule(date: string) {
  const [result, setResult] = useState<{ date: string; schedule: Schedule } | null>(null);
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  const reload = useCallback(() => setGeneration(current => current + 1), []);
  useCambios(['pedidos'], reload);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const schedule = await fetchSchedule(date, controller.signal);
        if (controller.signal.aborted) return;
        setResult({ date, schedule });
        setError('');
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, REFRESH_MS);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [date, generation]);

  return { schedule: result?.date === date ? result.schedule : null, error, reload };
}
