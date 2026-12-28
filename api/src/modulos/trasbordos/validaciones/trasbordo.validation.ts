import { BadRequestException } from '@nestjs/common';

import type { DestinoPrevisto, MotivoTrasbordo, NuevoTrasbordo, TipoFoto, TipoTrasbordo } from '../tipos/trasbordo.types';

const TIPOS = new Set<TipoTrasbordo>(['PROPIO', 'CLIENTE', 'AGENCIA']);
const MOTIVOS = new Set<MotivoTrasbordo>(['NO_LLEGA', 'EXCESO_CARGA', 'FALLA_CAMION', 'RECOGE_CLIENTE', 'ENVIO_PROVINCIA', 'OTRO']);
const FOTOS = new Set<TipoFoto>(['ENTREGA', 'RECEPCION', 'MERCADERIA', 'GUIA', 'COMPROBANTE']);
const DESTINOS = new Set<DestinoPrevisto>(['CLIENTE', 'AGENCIA', 'NINGUNO']);
const DIA_MS = 86_400_000;

function exigir(ok: unknown, mensaje: string): asserts ok { if (!ok) throw new BadRequestException(mensaje); }
const esId = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;

export function leerDia(value: unknown): string {
  exigir(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toJSON()?.startsWith(value), 'Indique una fecha válida.');
  return value as string;
}
/** Hasta un año: es lo que se compara en los resúmenes. */
export function leerDias(from: unknown, to: unknown): { desde: string; hasta: string } {
  const desde = leerDia(from), hasta = leerDia(to);
  const dias = (Date.parse(hasta) - Date.parse(desde)) / DIA_MS;
  exigir(dias >= 0 && dias <= 366, 'Elija un periodo de hasta un año.');
  return { desde, hasta };
}
export function leerIdTexto(value: unknown): number {
  const id = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : value;
  exigir(esId(id), 'Elija el trasbordo.');
  return id;
}
function texto(value: unknown, max: number, campo: string): string | null {
  if (value == null) return null;
  exigir(typeof value === 'string' && value.trim().length <= max, `${campo}: use hasta ${max} caracteres.`);
  return (value as string).trim() || null;
}
function pedidos(value: unknown): number[] {
  exigir(Array.isArray(value) && value.length > 0 && value.length <= 100 && value.every(esId) && new Set(value).size === value.length, 'Marque de 1 a 100 pedidos.');
  return value as number[];
}
function momento(value: unknown, ahora: number, campo: string): Date {
  const ms = typeof value === 'string' ? Date.parse(value) : typeof value === 'number' ? value : NaN;
  exigir(Number.isFinite(ms) && ms <= ahora + 5 * 60_000 && ms >= ahora - 7 * DIA_MS, `${campo} no es válida.`);
  return new Date(ms);
}

export function leerTrasbordo(body: unknown, ahora = Date.now()): NuevoTrasbordo {
  const b = (body ?? {}) as Record<string, unknown>;
  exigir(esId(b.orderId), 'Elija la orden de despacho.');
  exigir(TIPOS.has(b.type as TipoTrasbordo), 'Indique quién recibe la mercadería.');
  exigir(MOTIVOS.has(b.reason as MotivoTrasbordo), 'Elija el motivo.');
  const type = b.type as TipoTrasbordo;
  const note = texto(b.note, 500, 'Detalle');
  exigir(b.reason !== 'OTRO' || note, 'Con el motivo «Otro», escriba el detalle.');
  const comun = { orderId: b.orderId as number, date: leerDia(b.date), orders: pedidos(b.orders), type, reason: b.reason as MotivoTrasbordo, note,
    at: b.at == null ? null : momento(b.at, ahora, 'La hora del trasbordo') };
  const nadie = { truck: null, plate: null, receiver: null, document: null, agency: null, voucher: null };
  if (type === 'PROPIO') {
    const t = (b.truck ?? {}) as Record<string, unknown>;
    if (esId(t.orderId)) return { ...comun, ...nadie, truck: { orderId: t.orderId } };
    exigir(esId(t.vehicleId), 'Elija el camión que recibe.');
    exigir(typeof t.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time) && esId(t.driverId), 'El camión que recibe no tiene orden: indique su hora y su chofer.');
    exigir(t.assistantId == null || esId(t.assistantId), 'El auxiliar elegido no es válido.');
    exigir(t.departureId == null || esId(t.departureId), 'La salida elegida no es válida.');
    return { ...comun, ...nadie, truck: { vehicleId: t.vehicleId, time: t.time as string, driverId: t.driverId as number, assistantId: (t.assistantId as number | undefined) ?? null, departureId: (t.departureId as number | undefined) ?? null } };
  }
  const datos = { plate: texto(b.plate, 15, 'Placa')?.toUpperCase() ?? null, receiver: texto(b.receiver, 150, 'Nombre de quien recibe'), document: texto(b.document, 20, 'DNI') };
  if (type === 'CLIENTE') {
    exigir(datos.plate && datos.receiver && datos.document, 'Complete la placa, el nombre y el DNI de quien recibe.');
    return { ...comun, ...nadie, ...datos };
  }
  const agency = texto(b.agency, 150, 'Agencia');
  exigir(agency, 'Escriba el nombre de la agencia.');
  return { ...comun, ...nadie, ...datos, agency, voucher: texto(b.voucher, 60, 'Comprobante') };
}

export function leerAnulacion(body: unknown): { id: number; reason: string } {
  const { id, reason } = (body ?? {}) as Record<string, unknown>;
  exigir(esId(id), 'Elija el trasbordo.');
  const motivo = texto(reason, 300, 'Motivo');
  exigir(motivo, 'Escriba por qué se anula.');
  return { id, reason: motivo };
}
export function leerMarcas(body: unknown): { orders: number[]; to: DestinoPrevisto; agency: string | null; place: string | null } {
  const { orders, to, agency, place } = (body ?? {}) as Record<string, unknown>;
  exigir(DESTINOS.has(to as DestinoPrevisto), 'Indique quién recibirá los pedidos.');
  return { orders: pedidos(orders), to: to as DestinoPrevisto, agency: to === 'AGENCIA' ? texto(agency, 150, 'Agencia') : null, place: to === 'NINGUNO' ? null : texto(place, 250, 'Punto de encuentro') };
}
export function leerTipoFoto(value: unknown): TipoFoto {
  exigir(FOTOS.has(value as TipoFoto), 'Tipo de fotografía inválido.');
  return value as TipoFoto;
}
export function leerMomento(value: unknown): Date | null {
  if (value == null || value === '') return null;
  const ms = typeof value === 'string' && /^\d{10,15}$/.test(value) ? Number(value) : value;
  return momento(ms, Date.now(), 'La hora de la fotografía');
}
export function leerPunto(latitud: unknown, longitud: unknown): { latitude: number; longitude: number } | null {
  if (latitud == null || longitud == null || latitud === '' || longitud === '') return null;
  const latitude = Number(latitud), longitude = Number(longitud);
  exigir(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180, 'Ubicación inválida.');
  return { latitude, longitude };
}
export function leerRecepcion(body: unknown): { id: number; ok: boolean; note: string | null; at: Date } {
  const { transferId, ok, notes, receivedAt } = (body ?? {}) as Record<string, unknown>;
  exigir(esId(transferId) && typeof ok === 'boolean', 'Recepción inválida.');
  const note = texto(notes, 500, 'Observación');
  exigir(ok || note, 'Escriba qué faltó o llegó dañado.');
  return { id: transferId, ok, note, at: receivedAt == null ? new Date() : momento(receivedAt, Date.now(), 'La hora de recepción') };
}
