import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

export const RUTA_DESCARGA = '/descargar-app/';
export const DURACION_MS = 60 * 60_000;
/** Versión, vencimiento y firma HMAC-SHA256: cambiar cualquiera de los dos primeros invalida la firma. */
const FORMATO = /^([1-9][0-9]{0,9})\.([0-9a-z]{1,11})\.([0-9a-f]{64})$/;

export interface EnlaceApk { version: number; vence: number }
export interface InfoApk { version: number; bytes: number; sha256: string }

export const archivoApk = (version: number) => `RUTAS-GP-${version}.apk`;
const firma = (datos: string, secreto: string) => createHmac('sha256', `enlace-apk:${secreto}`).update(datos).digest();

export function firmarEnlace({ version, vence }: EnlaceApk, secreto: string): string {
  const datos = `${version}.${vence.toString(36)}`;
  return `${datos}.${firma(datos, secreto).toString('hex')}`;
}

/** null: no lo creó este servidor. `vigente` false: ya pasó su hora. */
export function leerEnlace(token: string, secreto: string, ahora = Date.now()): (EnlaceApk & { vigente: boolean }) | null {
  const partes = FORMATO.exec(token);
  if (!partes || !secreto) return null;
  if (!timingSafeEqual(firma(`${partes[1]}.${partes[2]}`, secreto), Buffer.from(partes[3], 'hex'))) return null;
  const vence = Number.parseInt(partes[2], 36);
  return { version: Number(partes[1]), vence, vigente: ahora < vence };
}

const huellas = new Map<string, { clave: string; sha256: Promise<string> }>();

/** Tamaño y SHA-256 del APK publicado; la huella se calcula una vez por archivo. */
export async function infoApk(carpeta: string, version: number): Promise<InfoApk> {
  const ruta = join(carpeta, archivoApk(version));
  const { size, mtimeMs } = await stat(ruta);
  const clave = `${size}|${mtimeMs}`;
  let huella = huellas.get(ruta);
  if (huella?.clave !== clave) {
    huella = { clave, sha256: calcular(ruta) };
    huellas.set(ruta, huella);
    huella.sha256.catch(() => huellas.delete(ruta));
  }
  return { version, bytes: size, sha256: await huella!.sha256 };
}

async function calcular(ruta: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const parte of createReadStream(ruta)) hash.update(parte as Buffer);
  return hash.digest('hex');
}

/** Versión publicada según latest.json. */
export async function versionPublicada(carpeta: string): Promise<{ version: number; nombre: string }> {
  const { versionCode, versionName } = JSON.parse(await readFile(join(carpeta, 'latest.json'), 'utf8')) as Record<string, unknown>;
  if (typeof versionCode !== 'number' || !Number.isSafeInteger(versionCode) || versionCode < 1) throw new Error('latest.json no tiene una versión válida.');
  return { version: versionCode, nombre: typeof versionName === 'string' ? versionName : String(versionCode) };
}

const hora = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });

function pagina(titulo: string, cuerpo: string): string {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${titulo} | RUTAS GP</title><style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f1f5f9;color:#0f172a;font:16px/1.5 system-ui,sans-serif}
main{box-sizing:border-box;width:min(420px,100%);padding:32px 24px;background:#fff;border-radius:16px;text-align:center}
img{width:72px;height:72px}h1{margin:12px 0 4px;font-size:1.4rem}p{margin:8px 0;color:#475569}
a{display:block;margin:20px 0;padding:14px;border-radius:10px;background:#0f172a;color:#fff;font-weight:600;text-decoration:none}
code{display:block;margin-top:6px;overflow-wrap:anywhere;font-size:.75rem}</style></head>
<body><main><img src="/icono-192.png" alt=""><h1>${titulo}</h1>${cuerpo}</main></body></html>`;
}

export const paginaVencida = () => pagina('Este enlace ya no sirve', '<p>Venció o no está completo. Pide uno nuevo a la persona que te lo envió.</p>');

export const paginaDescarga = (token: string, info: InfoApk, vence: number) => pagina('Aplicación RUTAS GP',
  `<p>Grupo Pecuario · ${(info.bytes / 1_048_576).toFixed(1)} MB</p>
<a href="${RUTA_DESCARGA}${token}/${archivoApk(info.version)}">Descargar aplicación</a>
<p>Este enlace vence el ${hora.format(vence)}.</p><p>Huella SHA-256 del archivo<code>${info.sha256}</code></p>`);
