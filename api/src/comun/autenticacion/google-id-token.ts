import { createPublicKey, createVerify, type JsonWebKey } from 'node:crypto';

/**
 * Validación del idToken que entrega Google (Credential Manager en Android).
 * Sin dependencias: descarga las llaves públicas de Google (JWKS) y verifica la
 * firma RS256, emisor, audiencia (ID de cliente web) y vigencia.
 */

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const EMISORES = new Set(['accounts.google.com', 'https://accounts.google.com']);
/** Tolerancia de reloj entre el servidor y Google. */
const MARGEN_RELOJ_S = 60;
/** El reloj del servidor puede ir atrasado: Google emite el token «en el futuro» y no es motivo para rechazarlo. */
const MARGEN_ATRASO_S = 5 * 60;

export interface GoogleIdentity {
  email: string;
  emailVerified: boolean;
  name: string | null;
  hostedDomain: string | null;
  subject: string;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
}

export type ObtenerLlaves = () => Promise<GoogleJwk[]>;

export class GoogleTokenError extends Error {}

let cache: { llaves: GoogleJwk[]; venceMs: number } | null = null;

/** Llaves de Google con caché según Cache-Control (por defecto 1 hora). */
export const llavesDeGoogle: ObtenerLlaves = async () => {
  if (cache && cache.venceMs > Date.now()) return cache.llaves;
  const respuesta = await fetch(GOOGLE_JWKS_URL, { signal: AbortSignal.timeout(8_000) });
  if (!respuesta.ok) throw new Error(`Google JWKS respondió HTTP ${respuesta.status}`);
  const cuerpo = (await respuesta.json()) as { keys?: GoogleJwk[] };
  const maxAge = /max-age=(\d+)/.exec(respuesta.headers.get('cache-control') ?? '')?.[1];
  cache = {
    llaves: cuerpo.keys ?? [],
    venceMs: Date.now() + (maxAge ? Number(maxAge) : 3_600) * 1_000,
  };
  return cache.llaves;
};

function decodificar(parte: string): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(parte, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    throw new GoogleTokenError('El token de Google no tiene un formato válido.');
  }
}

export async function verificarIdTokenGoogle(
  idToken: string,
  audiencias: readonly string[],
  obtenerLlaves: ObtenerLlaves = llavesDeGoogle,
  ahoraS: number = Math.floor(Date.now() / 1_000),
): Promise<GoogleIdentity> {
  const partes = idToken.split('.');
  if (partes.length !== 3) throw new GoogleTokenError('El token de Google no tiene un formato válido.');
  const [h, p, firma] = partes;
  const cabecera = decodificar(h);
  if (cabecera.alg !== 'RS256' || typeof cabecera.kid !== 'string') {
    throw new GoogleTokenError('El token de Google usa un algoritmo no admitido.');
  }

  const jwk = (await obtenerLlaves()).find((k) => k.kid === cabecera.kid);
  if (!jwk) throw new GoogleTokenError('La llave de firma del token de Google no es reconocida.');
  const verificador = createVerify('RSA-SHA256');
  verificador.update(`${h}.${p}`);
  const valida = verificador.verify(
    createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(firma, 'base64url'),
  );
  if (!valida) throw new GoogleTokenError('La firma del token de Google no es válida.');

  const datos = decodificar(p);
  if (!EMISORES.has(String(datos.iss))) throw new GoogleTokenError('El token no fue emitido por Google.');
  const aud = Array.isArray(datos.aud) ? datos.aud.map(String) : [String(datos.aud)];
  if (!aud.some((a) => audiencias.includes(a))) {
    throw new GoogleTokenError('El token de Google no corresponde a esta aplicación.');
  }
  const exp = Number(datos.exp);
  if (!Number.isFinite(exp) || exp + MARGEN_RELOJ_S < ahoraS) {
    throw new GoogleTokenError('El token de Google venció. Vuelva a intentarlo.');
  }
  const iat = Number(datos.iat);
  if (Number.isFinite(iat) && iat - MARGEN_ATRASO_S > ahoraS) {
    throw new GoogleTokenError('El token de Google aún no es válido.');
  }

  const email = typeof datos.email === 'string' ? datos.email.trim().toLowerCase() : '';
  if (!email) throw new GoogleTokenError('La cuenta de Google no compartió su correo.');

  return {
    email,
    emailVerified: datos.email_verified === true || datos.email_verified === 'true',
    name: typeof datos.name === 'string' ? datos.name : null,
    hostedDomain: typeof datos.hd === 'string' ? datos.hd.toLowerCase() : null,
    subject: String(datos.sub ?? ''),
  };
}
