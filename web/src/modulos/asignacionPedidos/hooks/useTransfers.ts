import { useCallback, useEffect, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { fetchTransfers } from '../servicios/trasbordos.service';
import type { Transfers } from '../tipos/trasbordo.types';

const REFRESH_MS = 60_000;
const NONE: Transfers = { ready: false, transfers: [], plans: [] };

/** Trasbordos de un periodo. Si falla, las demás pantallas siguen funcionando sin esta parte. */
export function useTransfers(from: string, to = from) {
  const key = from + to;
  const [result, setResult] = useState<{ key: string; data: Transfers } | null>(null);
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  const reload = useCallback(() => setGeneration(current => current + 1), []);
  useCambios(['pedidos'], reload);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const data = await fetchTransfers(from, to, controller.signal);
        if (controller.signal.aborted) return;
        setResult({ key: from + to, data });
        setError('');
      } catch (failure) {
        if (!controller.signal.aborted) setError((failure as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, REFRESH_MS);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [from, to, generation]);

  return { ...(result?.key === key ? result.data : NONE), loaded: result?.key === key, error, reload };
}
