import { apiFetch } from '../api/api-fetch';
import { API_BASE_URL } from '../../modulos/flota/servicios/fleet.service';

export type ServicioMapa = 'MAPA' | 'TEXTO' | 'CERCANAS';

/** Anota la consulta para «Consumo de mapas». Si no se puede anotar, no pasa nada: el mapa sigue. */
export function contar(service: ServicioMapa, rejected = false): void {
  apiFetch(`${API_BASE_URL}/maps/consumption/count`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ service, rejected }),
  }).catch(() => undefined);
}

export function esCuotaAgotada(error: unknown): boolean {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  return /RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|OVER_DAILY_LIMIT|quota/i.test(`${String(code)} ${String(message)}`);
}

/** Cuenta la consulta cuando Google responde; si la rechaza por cuota, queda como rechazada. */
export async function contando<T>(service: ServicioMapa, consulta: Promise<T>): Promise<T> {
  try {
    const respuesta = await consulta;
    contar(service);
    return respuesta;
  } catch (error) {
    if (esCuotaAgotada(error)) contar(service, true);
    throw error;
  }
}
