import { sinServidor, vigia } from '../conexion/conexion';
import { PESTANA } from '../tiempoReal/pestana';

/** La API ya no reconoce la sesión (venció o se cerró en otra pestaña). */
export const SESSION_EXPIRED_EVENT = 'rutas:sesion-vencida';

/**
 * Llamada a nuestra API. La sesión viaja sola en una cookie que esta página no puede
 * leer; si la API responde 401 se vuelve a mostrar el inicio de sesión.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('X-Pestana', PESTANA);
  let response: Response;
  try {
    response = await fetch(input, { ...init, headers });
  } catch (error) {
    // Cancelada por la propia pantalla no es un corte
    if (!init?.signal?.aborted) void vigia.sospechar();
    throw error;
  }
  if (sinServidor(response.status)) void vigia.sospechar();
  if (response.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  return response;
}
