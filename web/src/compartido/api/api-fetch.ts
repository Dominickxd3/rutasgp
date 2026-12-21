/** La API ya no reconoce la sesión (venció o se cerró en otra pestaña). */
export const SESSION_EXPIRED_EVENT = 'rutas:sesion-vencida';

/**
 * Llamada a nuestra API. La sesión viaja sola en una cookie que esta página no puede
 * leer; si la API responde 401 se vuelve a mostrar el inicio de sesión.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  return response;
}
