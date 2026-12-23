import { join } from 'node:path';

import { carpetaDelDia, nombreSeguro } from '../../checklist/utilidades/carpeta';
import { leerJpeg } from '../../checklist/utilidades/pdf';
import { distanceToPolygonMeters, distanceToSegmentMeters } from '../../geocercas/utilidades/geofence-geometry';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';
import { Constancia, type Tono } from './constancia-entrega';

export interface EntregaGuardada {
  id: string; destinationId: string; confirmedTimestamp: number; result: string; clientId: string | null; plate: string;
  receiverName: string | null; notes: string | null; latitude: number | null; longitude: number | null; accuracyMeters: number | null;
  lastKnown: { latitude: number; longitude: number; accuracyMeters: number; ageSeconds: number } | null;
}
export interface FotoEntrega { id: string; tipo: string }
export interface PedidoEntregado { numero: string; cliente: string; clienteId: number | null }
/** Dónde se cerró la entrega respecto de la geocerca del cliente. */
export interface Comparacion {
  estado: 'DENTRO' | 'FUERA' | 'SIN_GEOCERCA' | 'SIN_UBICACION';
  /** Metros hasta el borde de la geocerca más cercana del cliente; 0 dentro. */
  metros: number | null;
  geocerca: string | null;
}

const TIPOS: Record<string, string> = { FIRMA: 'Firma de quien recibe', FOTO_GUIA: 'Guía', FOTO_PRODUCTO: 'Producto' };
const RESULTADOS: Record<string, { texto: string; tono: Tono }> = {
  COMPLETA: { texto: 'Entrega completa', tono: 'verde' }, PARCIAL: { texto: 'Entrega parcial', tono: 'ambar' },
  RECHAZADA: { texto: 'Entrega rechazada', tono: 'rojo' }, NO_REALIZADA: { texto: 'Entrega no realizada', tono: 'rojo' },
};
export const nombreTipo = (tipo: string) => TIPOS[tipo] ?? tipo.replace(/^FOTO_/, '').replaceAll('_', ' ').toLowerCase().replace(/^./, (l) => l.toUpperCase());

export const idPedido = (e: Pick<EntregaGuardada, 'destinationId'>): number | null => {
  const id = /^ped-(\d{1,10})$/.exec(e.destinationId)?.[1];
  return id && Number(id) > 0 && Number(id) <= 2147483647 ? Number(id) : null;
};
export function posicion(e: EntregaGuardada) {
  if (e.latitude !== null && e.longitude !== null) return { latitude: e.latitude, longitude: e.longitude, accuracyMeters: e.accuracyMeters, ageSeconds: 0 };
  return e.lastKnown;
}

export function compararGeocerca(e: EntregaGuardada, clienteId: number | null, geocercas: ClientGeofence[]): Comparacion {
  const punto = posicion(e);
  if (!punto) return { estado: 'SIN_UBICACION', metros: null, geocerca: null };
  const distancias = (clienteId === null ? [] : geocercas)
    .filter((g) => g.clienteId === clienteId || g.otherCustomerIds?.includes(clienteId!))
    .map(({ name, geometry }) => ({
      name, metros: geometry.shape === 'circle'
        ? Math.max(0, distanceToSegmentMeters(punto, geometry, geometry) - geometry.radius) : distanceToPolygonMeters(punto, geometry.vertices),
    })).sort((a, b) => a.metros - b.metros);
  if (!distancias.length) return { estado: 'SIN_GEOCERCA', metros: null, geocerca: null };
  const [{ name, metros }] = distancias;
  return { estado: metros === 0 ? 'DENTRO' : 'FUERA', metros: Math.round(metros), geocerca: name };
}

/** Perú no cambia de hora: siempre UTC-5. */
export function enLima(ms: number): { fecha: string; hora: string } {
  const iso = new Date(ms - 5 * 3_600_000).toISOString();
  return { fecha: iso.slice(0, 10), hora: iso.slice(11, 16) };
}
const etiqueta = (e: EntregaGuardada, p: PedidoEntregado) => nombreSeguro(`${enLima(e.confirmedTimestamp).hora.replace(':', '-')} Pedido ${p.numero} ${p.cliente}`, 70);

/** AFT-456 \\ 2026-12 Diciembre \\ 21 \\ Entregas */
export function rutasEntrega(raiz: string, e: EntregaGuardada, p: PedidoEntregado) {
  const carpeta = join(carpetaDelDia(raiz, e.plate || 'SIN PLACA', enLima(e.confirmedTimestamp).fecha), 'Entregas');
  const nombre = `Entrega ${etiqueta(e, p)} ${e.id.slice(0, 4)}`;
  return {
    foto: (f: FotoEntrega) => join(carpeta, `Fotos ${nombre}`, `${nombreSeguro(nombreTipo(f.tipo))} ${f.id.slice(0, 8)}.jpg`),
  };
}

export function validacion(c: Comparacion): { texto: string; tono: Tono } {
  switch (c.estado) {
    case 'DENTRO': return { texto: 'Dentro de la geocerca', tono: 'verde' };
    case 'FUERA': return { texto: `Fuera: a ${c.metros} m de la geocerca`, tono: 'rojo' };
    case 'SIN_GEOCERCA': return { texto: 'Cliente sin geocerca', tono: 'gris' };
    default: return { texto: 'Sin ubicación', tono: 'ambar' };
  }
}

export function pdfEntrega(e: EntregaGuardada, p: PedidoEntregado, c: Comparacion, fotos: Array<FotoEntrega & { datos: Buffer }>): Buffer {
  const { fecha, hora } = enLima(e.confirmedTimestamp);
  const punto = posicion(e);
  const firma = fotos.find(({ tipo }) => tipo === 'FIRMA');
  return new Constancia().escribir({
    estado: RESULTADOS[e.result] ?? { texto: e.result, tono: 'gris' },
    pedido: p.numero, cliente: p.cliente, placa: e.plate || 'Sin placa', receptor: e.receiverName || 'Sin nombre registrado',
    fechaHora: `${fecha.split('-').reverse().join('/')} · ${hora}`,
    fotos: fotos.filter(({ tipo }) => tipo !== 'FIRMA').map(({ datos }) => leerJpeg(datos)),
    firma: firma && leerJpeg(firma.datos),
    observaciones: e.notes?.trim() || 'Sin observaciones',
    coordenadas: punto ? `${punto.latitude.toFixed(6)}, ${punto.longitude.toFixed(6)}` : 'Sin ubicación',
    precision: punto ? `${punto.accuracyMeters === null ? 'Sin dato' : `±${Math.round(punto.accuracyMeters)} metros`}`
      + (punto.ageSeconds > 60 ? ` · última conocida, de ${Math.round(punto.ageSeconds / 60)} min antes` : '') : 'Sin dato',
    validacion: validacion(c),
  });
}
