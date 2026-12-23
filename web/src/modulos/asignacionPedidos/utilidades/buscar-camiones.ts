import type { Vehicle } from '../tipos/dispatch.types';

export type FiltroCarga = 'todos' | 'vacios' | 'cargados';

/** Placa sin guiones ni espacios: «bxu791» encuentra «BXU-791». */
export const normalizarPlaca = (placa: string) => placa.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function buscarCamiones(camiones: Vehicle[], placa: string, carga: FiltroCarga): Vehicle[] {
  return camiones
    .filter(camion => normalizarPlaca(camion.placa).includes(normalizarPlaca(placa))
      && (carga === 'todos' || (carga === 'cargados') === camion.pedidos_a_bordo > 0))
    .sort((a, b) => a.placa.localeCompare(b.placa, 'es', { numeric: true }));
}
