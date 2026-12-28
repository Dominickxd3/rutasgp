import type { FotoTrasbordo, MotivoTrasbordo, Posicion, TipoFoto, TipoTrasbordo, Trasbordo } from '../tipos/trasbordo.types';
import { fotosQueFaltan, metrosEntre } from './evidencia';

type Decimal = number | string | null;
export interface FilaTrasbordo {
  id_trasbordo: number; tipo: TipoTrasbordo; motivo: MotivoTrasbordo; nota: string | null; fecha: string; ocurrido_utc: Date; unidad: string;
  id_despacho_origen: number; id_vehiculo_origen: number; placa_origen: string; chofer_origen: string; auxiliar_origen: string | null; anio_origen: number; correlativo_origen: number;
  latitud_origen: Decimal; longitud_origen: Decimal; gps_origen_utc: Date | null;
  id_despacho_destino: number | null; id_vehiculo_destino: number | null; placa_destino: string | null; chofer_destino: string | null; auxiliar_destino: string | null;
  anio_destino: number | null; correlativo_destino: number | null; latitud_destino: Decimal; longitud_destino: Decimal; gps_destino_utc: Date | null;
  placa_externa: string | null; receptor: string | null; documento: string | null; agencia: string | null; comprobante: string | null;
  registrado_por: string; registrado_utc: Date; recibido_conforme: boolean | null; recibido_nota: string | null; recibido_por: string | null; recibido_utc: Date | null;
  anulado_por: string | null; anulado_utc: Date | null; motivo_anulacion: string | null;
}
export interface FilaPedido { id_trasbordo: number; id_pedido_erp: number; numero: string | null; cliente: string | null; zona: string | null; peso_neto: number | null }
export interface FilaFoto {
  id_foto: string; id_trasbordo: number; tipo: TipoFoto; origen: 'WEB' | 'APP'; subida_por: string; subida_utc: Date; tomada_utc: Date | null; latitud: number | null; longitud: number | null;
}

const orden = (anio: number, correlativo: number) => `OD-${anio}-${String(correlativo).padStart(4, '0')}`;
const punto = (latitud: Decimal, longitud: Decimal, at: Date | null): Posicion | null =>
  latitud === null || longitud === null || !at ? null : { latitude: Number(latitud), longitude: Number(longitud), at: at.toISOString() };
const foto = (f: FilaFoto): FotoTrasbordo => ({
  id: f.id_foto.toLowerCase(), type: f.tipo, source: f.origen, by: f.subida_por, at: f.subida_utc.toISOString(), takenAt: f.tomada_utc?.toISOString() ?? null,
  position: f.latitud === null || f.longitud === null ? null : { latitude: f.latitud, longitude: f.longitud },
});

export function armarTrasbordos(filas: FilaTrasbordo[], pedidos: FilaPedido[], fotos: FilaFoto[]): Array<Trasbordo & { unitId: string }> {
  return filas.map((t) => {
    const photos = fotos.filter(({ id_trasbordo: id }) => id === t.id_trasbordo).map(foto);
    const a = punto(t.latitud_origen, t.longitud_origen, t.gps_origen_utc);
    const b = punto(t.latitud_destino, t.longitud_destino, t.gps_destino_utc);
    return {
      id: t.id_trasbordo, unitId: t.unidad, type: t.tipo, reason: t.motivo, note: t.nota, date: t.fecha, at: t.ocurrido_utc.toISOString(),
      registeredBy: t.registrado_por, registeredAt: t.registrado_utc.toISOString(),
      from: { orderId: t.id_despacho_origen, number: orden(t.anio_origen, t.correlativo_origen), vehicleId: t.id_vehiculo_origen, plate: t.placa_origen,
        driver: t.chofer_origen, assistant: t.auxiliar_origen, position: a },
      to: t.id_vehiculo_destino === null ? null : { orderId: t.id_despacho_destino!, number: orden(t.anio_destino!, t.correlativo_destino!),
        vehicleId: t.id_vehiculo_destino, plate: t.placa_destino!, driver: t.chofer_destino!, assistant: t.auxiliar_destino, position: b },
      plate: t.placa_externa, receiver: t.receptor, document: t.documento, agency: t.agencia, voucher: t.comprobante,
      meters: a && b ? metrosEntre(a, b) : null,
      orders: pedidos.filter(({ id_trasbordo: id }) => id === t.id_trasbordo)
        .map((p) => ({ id: p.id_pedido_erp, number: p.numero, client: p.cliente, zone: p.zona, weightKg: p.peso_neto })),
      photos, missing: fotosQueFaltan(t.tipo, photos),
      received: t.recibido_utc ? { ok: t.recibido_conforme === true, note: t.recibido_nota, by: t.recibido_por ?? '', at: t.recibido_utc.toISOString() } : null,
      cancelled: t.anulado_utc ? { by: t.anulado_por ?? '', at: t.anulado_utc.toISOString(), reason: t.motivo_anulacion ?? '' } : null,
    };
  });
}
