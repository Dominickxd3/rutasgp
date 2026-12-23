import { join } from 'node:path';

import { carpetaDelDia, nombreSeguro } from '../../checklist/utilidades/carpeta';
import { LOGO } from '../../checklist/utilidades/logo';
import { ANCHO_UTIL, leerJpeg, Pdf } from '../../checklist/utilidades/pdf';
import { distanceToPolygonMeters, distanceToSegmentMeters } from '../../geocercas/utilidades/geofence-geometry';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';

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
const RESULTADOS: Record<string, string> = { COMPLETA: 'Completa', PARCIAL: 'Parcial', RECHAZADA: 'Rechazada', NO_REALIZADA: 'No realizada' };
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
    pdf: join(carpeta, `${nombre}.pdf`),
    foto: (f: FotoEntrega) => join(carpeta, `Fotos ${nombre}`, `${nombreSeguro(nombreTipo(f.tipo))} ${f.id.slice(0, 8)}.jpg`),
  };
}

export function textoGeocerca(c: Comparacion): string {
  switch (c.estado) {
    case 'DENTRO': return `Dentro de la geocerca (${c.geocerca})`;
    case 'FUERA': return `FUERA: a ${c.metros} m de la geocerca (${c.geocerca})`;
    case 'SIN_GEOCERCA': return 'El cliente no tiene geocerca';
    default: return 'El celular no tenía ubicación';
  }
}

/** Hoja de la entrega, con el mismo formato que el checklist. */
export function pdfEntrega(e: EntregaGuardada, p: PedidoEntregado, c: Comparacion, fotos: Array<FotoEntrega & { datos: Buffer }>): Buffer {
  const pdf = new Pdf();
  pdf.titulo('GRUPO PECUARIO', 'CONSTANCIA DE ENTREGA DE PEDIDO', leerJpeg(LOGO));
  const dato = (titulo: string, valor: string, negrita = false) => pdf.fila([
    { texto: titulo, ancho: 120, negrita: true, fondo: 0.95 }, { texto: valor, ancho: ANCHO_UTIL - 120, negrita },
  ]);
  const { fecha, hora } = enLima(e.confirmedTimestamp);
  const punto = posicion(e);
  dato('Pedido', p.numero);
  dato('Cliente', p.cliente);
  dato('Placa', e.plate || '-');
  dato('Fecha y hora', `${fecha.split('-').reverse().join('/')} ${hora}`);
  dato('Resultado', RESULTADOS[e.result] ?? e.result, e.result !== 'COMPLETA');
  dato('Recibido por', e.receiverName || '-');
  if (e.notes) dato('Observaciones', e.notes);
  dato('Ubicación', punto ? `${punto.latitude.toFixed(6)}, ${punto.longitude.toFixed(6)}${punto.accuracyMeters === null ? '' : ` (± ${Math.round(punto.accuracyMeters)} m)`}`
    + (punto.ageSeconds > 60 ? `. Última conocida, de ${Math.round(punto.ageSeconds / 60)} min antes` : '') : 'Sin ubicación');
  dato('Geocerca', textoGeocerca(c), c.estado === 'FUERA');
  pdf.espacio(8);
  if (!fotos.length) pdf.texto('Fotos y firma pendientes de recibir del celular.');
  const anchos = [24, 165, 0, ANCHO_UTIL - 189];
  const enOrden = [...fotos].sort((a, b) => Number(a.tipo === 'FIRMA') - Number(b.tipo === 'FIRMA'));
  enOrden.forEach((f, i) => pdf.filaControl({
    numero: String(i + 1), nombre: nombreTipo(f.tipo), detalle: [], marcas: [], falla: true,
    fotos: [{ foto: leerJpeg(f.datos), aviso: 'No se pudo mostrar; véala en la carpeta.' }],
  }, anchos, () => undefined));
  return pdf.generar(`Entrega ${e.id}`);
}
