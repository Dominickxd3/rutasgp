import { sinServidor, vigia } from '../../../compartido/conexion/conexion';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { Punto, SinPunto } from './ubicacion.service';
import type { AccessOptions, SessionUser } from '../tipos/session.types';

// Usa fetch directo: aquí un 401 es «contraseña incorrecta», no una sesión vencida.
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/acceso/${path}`, {
      ...init, cache: 'no-store', headers: { Accept: 'application/json', ...init?.headers },
    });
  } catch {
    void vigia.sospechar();
    throw new Error('No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.');
  }
  if (sinServidor(response.status)) void vigia.sospechar();
  const body = await response.json().catch(() => null) as (T & { message?: unknown }) | null;
  if (!response.ok || !body) {
    throw new Error(response.status < 500 && typeof body?.message === 'string'
      ? body.message : 'El servidor no pudo responder. Intenta de nuevo en un momento.');
  }
  return body;
}

export function fetchSession(): Promise<{ user: SessionUser | null; options: AccessOptions }> {
  return call('sesion');
}

async function enter(path: string, body: object): Promise<SessionUser> {
  return (await call<{ user: SessionUser }>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })).user;
}
export const login = (username: string, password: string, ubicacion: Punto) => enter('login', { username, password, ubicacion });
export const loginWithGoogle = (idToken: string, ubicacion: Punto) => enter('google', { idToken, ubicacion });

/** `punto`: desde dónde se cierra la sesión, o por qué no se sabe. */
export async function logout(punto: Punto | SinPunto): Promise<void> {
  await call('salir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(punto) });
}
