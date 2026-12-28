import { apiFetch } from '../../../compartido/api/api-fetch';
import { sinServidor } from '../../../compartido/conexion/conexion';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { NewTransfer, TransferPhotoType, TransferPlan, Transfers } from '../tipos/trasbordo.types';
import { SinRespuesta } from './dispatch.service';

const URL_BASE = API_BASE_URL + '/orders/transfers';
/** Lado mayor de la foto que se envía: se leen los números de una guía y pesa menos de 1 MB. */
const MAX_SIDE = 2000;

async function call(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await apiFetch(URL_BASE + path, { ...init, cache: 'no-store' });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new SinRespuesta();
  }
  if (sinServidor(response.status)) throw new SinRespuesta();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudo consultar los trasbordos.');
  }
  return response;
}
const post = (path: string, body: object) => call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const fetchTransfers = (from: string, to: string, signal: AbortSignal): Promise<Transfers> =>
  call('?' + new URLSearchParams({ from, to }), { signal }).then(response => response.json());
export const fetchDistance = (a: number, b: number, at: string, signal: AbortSignal): Promise<{ meters: number | null }> =>
  call('/distance?' + new URLSearchParams({ a: String(a), b: String(b), at }), { signal }).then(response => response.json());
export const registerTransfer = (transfer: NewTransfer): Promise<{ id: number }> => post('/register', transfer).then(response => response.json());
export const cancelTransfer = (id: number, reason: string) => post('/cancel', { id, reason }).then(() => undefined);
export const savePlan = (orders: number[], plan: Omit<TransferPlan, 'orderId'>) => post('/plan', { orders, ...plan }).then(() => undefined);
export const transferPhotoUrl = (id: number, photo: string) => URL_BASE + '/photo?' + new URLSearchParams({ transfer: String(id), photo });

export async function uploadTransferPhoto(id: number, type: TransferPhotoType, file: Blob): Promise<void> {
  await call('/photo?' + new URLSearchParams({ transfer: String(id), photo: crypto.randomUUID(), type }), { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: await toJpeg(file) });
}

/** La pasa a JPEG entera, sin recortar: es una prueba. */
async function toJpeg(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => { throw new Error('El archivo no es una imagen que se pueda leer.'); });
  const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('El navegador no pudo preparar la imagen.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('El navegador no pudo preparar la imagen.')), 'image/jpeg', .85));
}
