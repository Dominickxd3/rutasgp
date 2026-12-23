import { useEffect, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { dispatchRequest } from '../servicios/dispatch.service';
import type { DispatchDay } from '../tipos/dispatch.types';
import { hoyEnLima, moverDia } from '../utilidades/dispatch-format';

const EVERY_MS = 60_000;

/** Pedidos de cada día de la semana que empieza en `monday`. null = todavía no se sabe. */
export function useDispatchDays(monday: string): Map<string, number> | null {
  const [state, setState] = useState<{ monday: string; counts: Map<string, number> } | null>(null);
  const [generation, setGeneration] = useState(0);
  useCambios(['pedidos'], () => setGeneration(current => current + 1));
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const days = await dispatchRequest<DispatchDay[]>(`/days?from=${monday}&to=${moverDia(monday, 6)}`, { signal: controller.signal });
        // De días pasados la lista solo trae lo pesado: el número debe coincidir
        if (!controller.signal.aborted) setState({ monday, counts: new Map(days.map(day => [day.date, day.date < hoyEnLima() ? day.weighed : day.orders])) });
      } catch { /* se queda con lo último; los días se pueden elegir igual */ }
      if (!controller.signal.aborted) timer = setTimeout(refresh, EVERY_MS);
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [monday, generation]);
  return state?.monday === monday ? state.counts : null;
}
