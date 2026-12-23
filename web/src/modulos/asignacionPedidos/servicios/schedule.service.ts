import { apiFetch } from '../../../compartido/api/api-fetch';
import { sinServidor } from '../../../compartido/conexion/conexion';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { PastTrip, Schedule, Staff } from '../tipos/schedule.types';
import { SinRespuesta } from './dispatch.service';

async function call(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await apiFetch(API_BASE_URL + '/orders/schedule' + path, { ...init, cache: 'no-store' });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new SinRespuesta();
  }
  if (sinServidor(response.status)) throw new SinRespuesta();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudo consultar la orden de despacho.');
  }
  return response;
}

const post = (path: string, body: object) =>
  call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(() => undefined);

export const fetchSchedule = (date: string, signal: AbortSignal): Promise<Schedule> =>
  call('?date=' + encodeURIComponent(date), { signal }).then(response => response.json());
export const fetchStaff = (): Promise<Staff[]> => call('/people').then(response => response.json());
export const fetchTruckHistory = (vehicleId: number, signal: AbortSignal): Promise<PastTrip[]> =>
  call('/history?vehicleId=' + vehicleId, { signal }).then(response => response.json());
export const saveDeparture = (departure: { date: string; vehicleId: number; departureId: number | null; time: string; returnTime: string | null; driverId: number; assistantId: number | null }) =>
  post('/departure', departure);
export const removeDeparture = (date: string, vehicleId: number, departureId: number) => post('/remove', { date, vehicleId, departureId });
export const createOrders = (date: string, trucks: Array<{ vehicleId: number; departureId: number; orders: number[] }>) => post('/confirm', { date, trucks });
export const reopenTruck = (id: number) => post('/reopen', { id });
