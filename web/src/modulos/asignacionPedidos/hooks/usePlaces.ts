import { useCallback, useEffect, useState } from 'react';
import { useCambios } from '../../../compartido/tiempoReal/useCambios';
import { dispatchRequest } from '../servicios/dispatch.service';
import type { OrderPlace, PlacesOfDay } from '../tipos/punto.types';

/** Los cambios de GP Comercial llegan solos en segundos; esto cubre los del ERP y una conexión caída. */
const REFRESH_MS = 60_000;

/** Dónde se entrega cada pedido del día. Si falla, la asignación sigue funcionando sin esta parte. */
export function usePlaces(date: string) {
  const [result, setResult] = useState<{ date: string; ready: boolean; places: Map<number, OrderPlace> } | null>(null);
  const [generation, setGeneration] = useState(0);
  const reload = useCallback(() => setGeneration(current => current + 1), []);
  useCambios(['pedidos', 'puntos'], reload);

  useEffect(() => {
    if (!date) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const { ready, places } = await dispatchRequest<PlacesOfDay>('/points?date=' + encodeURIComponent(date), { signal: controller.signal });
        if (!controller.signal.aborted) setResult({ date, ready, places: new Map(places.map(place => [place.orderId, place])) });
      } catch {
        // Queda lo último que se leyó
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, REFRESH_MS);
      }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [date, generation]);

  const current = result?.date === date ? result : null;
  return { places: current?.places ?? null, ready: current?.ready ?? false, reload };
}
