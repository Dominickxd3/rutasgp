import { useEffect, useRef } from 'react';

import { API_BASE_URL } from '../../modulos/flota/servicios/fleet.service';
import { apiFetch } from '../api/api-fetch';
import type { Cambio, TemaCambio } from './cambio.types';
import { escuchar, repartir, type Oyente } from './reparto';

const REINTENTO_MS = 5_000;

/** Avisa cuando otra persona cambia algo de esos temas. La lista llega vacía si solo hay que volver a leer. */
export function useCambios(temas: readonly TemaCambio[], avisar: Oyente): void {
  const actual = useRef(avisar);
  actual.current = avisar;
  const clave = temas.join();
  useEffect(() => escuchar(clave.split(',') as TemaCambio[], (cambios) => actual.current(cambios)), [clave]);
}

/**
 * Conexión en vivo: deja una consulta abierta que el servidor responde en cuanto alguien cambia
 * algo, y la vuelve a abrir. Se usa una sola vez, en la plantilla.
 */
export function useConexionEnVivo(): void {
  useEffect(() => {
    const control = new AbortController();
    const pausa = () => new Promise<void>((resolve) => { window.setTimeout(resolve, REINTENTO_MS); });
    void (async () => {
      let cursor = '';
      while (!control.signal.aborted) {
        try {
          const response = await apiFetch(`${API_BASE_URL}/cambios${cursor && `?desde=${encodeURIComponent(cursor)}`}`,
            { signal: control.signal, cache: 'no-store' });
          if (!response.ok) { await pausa(); continue; }
          const lote = await response.json() as { cursor: string; cambios: Cambio[]; recargar: boolean };
          cursor = lote.cursor;
          repartir(lote.cambios, lote.recargar);
        } catch {
          // Sin red o servidor reiniciando: el cursor se conserva para no perder lo que pase mientras tanto
          if (!control.signal.aborted) await pausa();
        }
      }
    })();
    return () => control.abort();
  }, []);
}
