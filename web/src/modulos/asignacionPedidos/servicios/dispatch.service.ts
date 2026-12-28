import { apiFetch } from '../../../compartido/api/api-fetch';
import { sinServidor } from '../../../compartido/conexion/conexion';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';

/** No hubo respuesta: no se sabe si el servidor alcanzó a guardar. */
export class SinRespuesta extends Error {
  constructor() { super('No hay conexión con el servidor.'); }
}

export async function dispatchRequest<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await apiFetch(API_BASE_URL + '/orders/dispatch' + path, {
      ...init,
      cache: 'no-store',
      headers: { Accept: 'application/json', ...init?.headers },
    });
  } catch {
    throw new SinRespuesta();
  }
  if (sinServidor(response.status)) throw new SinRespuesta();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudo consultar despacho.');
  }
  // Las escrituras responden sin contenido
  return (response.status === 204 ? undefined : await response.json()) as T;
}
