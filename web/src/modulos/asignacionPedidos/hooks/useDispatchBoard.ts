import { useEffect, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { dispatchRequest } from '../servicios/dispatch.service';
import type { Order, Vehicle } from '../tipos/dispatch.types';

type Board = { orders: Order[]; vehicles: Vehicle[] };
const REFRESH_MS = 30_000;

/** Pedidos de un día y en qué camión va cada uno, solo para leer. */
export function useDispatchBoard(date: string) {
  const [result, setResult] = useState<{ date: string; board: Board } | null>(null);
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  useCambios(['pedidos'], () => setGeneration(current => current + 1));

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const board = await dispatchRequest<Board>('?date=' + encodeURIComponent(date), { signal: controller.signal });
        if (controller.signal.aborted) return;
        setResult({ date, board });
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

  return { board: result?.date === date ? result.board : null, error };
}
