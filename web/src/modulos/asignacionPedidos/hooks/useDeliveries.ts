import { useEffect, useState } from 'react';
import { fetchDeliveries } from '../servicios/delivery.service';
import type { DeliveryList } from '../tipos/delivery.types';

const REFRESH_MS = 30_000;

/** Entregas de un día; se vuelven a leer solas. `list` es null si el servidor todavía no recibe evidencias. */
export function useDeliveries(date: string) {
  const [result, setResult] = useState<{ date: string; list: DeliveryList | null } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const list = await fetchDeliveries(date, controller.signal);
        if (controller.signal.aborted) return;
        setResult({ date, list });
        setError('');
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, REFRESH_MS);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [date]);

  return { loaded: result?.date === date, list: result?.date === date ? result.list : null, error };
}
