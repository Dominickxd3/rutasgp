import { apiFetch } from '../../../compartido/api/api-fetch';
import { sinServidor } from '../../../compartido/conexion/conexion';
import { API_BASE_URL } from '../../flota/servicios/fleet.service';
import type { DeliveryList } from '../tipos/delivery.types';
import { SinRespuesta } from './dispatch.service';

/** Entregas de un día; null si el servidor todavía no recibe evidencias. */
export async function fetchDeliveries(date: string, signal: AbortSignal): Promise<DeliveryList | null> {
  let response: Response;
  try {
    response = await apiFetch(`${API_BASE_URL}/deliveries?${new URLSearchParams({ from: date, to: date })}`, { signal, cache: 'no-store' });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SinRespuesta();
  }
  if (response.status === 404) return null;
  if (sinServidor(response.status)) throw new SinRespuesta();
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: unknown } | null;
    throw new Error(typeof body?.message === 'string' ? body.message : 'No se pudieron consultar las entregas.');
  }
  return response.json();
}
export const deliveryPhotoUrl = (id: string, photo: string) => `${API_BASE_URL}/deliveries/${id}/photos/${photo}`;
export const deliveryPdfUrl = (id: string) => `${API_BASE_URL}/deliveries/${id}/pdf`;
