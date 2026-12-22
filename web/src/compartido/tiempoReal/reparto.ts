import type { Cambio, TemaCambio } from './cambio.types';
import { PESTANA } from './pestana';

export type Oyente = (cambios: Cambio[]) => void;
const oyentes = new Set<{ temas: readonly TemaCambio[]; avisar: Oyente }>();

/** Entrega los cambios de otras pestañas; con `recargar` (se perdió el hilo) todas vuelven a leer. */
export function repartir(cambios: Cambio[], recargar: boolean, propia = PESTANA): void {
  const ajenos = cambios.filter((cambio) => cambio.pestana !== propia);
  for (const { temas, avisar } of [...oyentes]) {
    const suyos = ajenos.filter((cambio) => temas.includes(cambio.tema));
    if (recargar || suyos.length) avisar(suyos);
  }
}

export function escuchar(temas: readonly TemaCambio[], avisar: Oyente): () => void {
  const oyente = { temas, avisar };
  oyentes.add(oyente);
  return () => { oyentes.delete(oyente); };
}
