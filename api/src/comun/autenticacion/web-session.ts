import { signMobileToken, verifyMobileToken } from './mobile-token';

export const WEB_SESSION_COOKIE = 'rutas_sesion';

export interface WebSession {
  /** User_Logon del ERP, o el correo si entró con Google. */
  username: string;
  /** Nombre tal como está en el ERP. */
  name: string;
  /** Momento de expiración en milisegundos. */
  expiresAt: number;
  /** Entró con Google. Sin valor = usuario del ERP. */
  source?: 'google';
}

/** Firma distinta a la de la app: el token de un celular no abre la web, ni al revés. */
const webSecret = (secret: string): string => `web-session:${secret}`;

export function signWebSession(session: WebSession, secret: string): string {
  return signMobileToken({
    sub: session.username, name: session.name, exp: session.expiresAt, ...(session.source ? { src: session.source } : {}),
  }, webSecret(secret));
}

/** Sesión de la cookie, o null si falta, venció o no la firmó esta API. */
export function readWebSession(cookieHeader: unknown, secret: string, now = Date.now()): WebSession | null {
  if (typeof cookieHeader !== 'string' || !secret) return null;
  const prefix = `${WEB_SESSION_COOKIE}=`;
  const cookie = cookieHeader.split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix));
  const payload = cookie ? verifyMobileToken(cookie.slice(prefix.length), webSecret(secret), now) : null;
  if (!payload) return null;
  return {
    username: payload.sub, name: payload.name, expiresAt: payload.exp, ...(payload.src ? { source: payload.src } : {}),
  };
}

/**
 * La cookie no la puede leer el JavaScript de la página (HttpOnly) y no viaja desde
 * otros sitios (SameSite=Strict). Con token vacío se borra.
 */
export function webSessionCookie(token: string, maxAgeSeconds: number, secure: boolean): string {
  return `${WEB_SESSION_COOKIE}=${token}; Path=/api; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
}
