import { apiFetch } from '../../../compartido/api/api-fetch';
import { sinServidor } from '../../../compartido/conexion/conexion';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { NewTransfer, TransferPlan, Transfers } from '../tipos/trasbordo.types';
import { SinRespuesta } from './dispatch.service';

const URL_BASE = API_BASE_URL + '/orders/transfers';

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
