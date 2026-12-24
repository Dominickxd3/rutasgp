import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';
import { elegirDirecciones } from '../../geocercasClientes/utilidades/direccion-cliente';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';

/** Pedidos que lleva el camión y su salida, si ya está confirmada. El orden de visita lo decide el chofer. */
export interface DespachoCelular {
  /** Estable durante el día: con él la app guarda qué pedidos se cerraron, se confirme o no la orden. */
  id: string;
  number: string | null;
  date: string;
  departure: string | null;
  returnTime: string | null;
  driver: string | null;
  assistant: string | null;
  stops: ParadaCelular[];
}
/** Una por pedido: cada uno se cierra por separado. */
export interface ParadaCelular {
  id: string;
  clientId: number | null;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  orders: Array<{ id: number; number: string; weightKg: number; products: Array<{ name: string; units: number; weightKg: number }> }>;
}

export interface SalidaConfirmada {
  /** La orden de despacho: define qué pedidos lleva este viaje. */
  despacho: number;
  anio: number; correlativo: number; fecha: string; hora: string; retorno: string | null; chofer: string; auxiliar: string | null;
}
/** Una fila por producto de cada pedido. */
export interface FilaPedido {
  id_pvt: number; numero: string | null; fecha: string; id_analit: number | null; cliente: string | null;
  direccion: string | null; distrito: string | null; producto: string | null; unidades: number | null; kilos: number | null;
}

const DIA_MS = 86_400_000;

/** Día y hora de Lima (UTC-5, sin horario de verano). */
export function enLima(ahora: Date): { hoy: string; ayer: string; hora: string } {
  const lima = ahora.getTime() - 5 * 3_600_000;
  const iso = new Date(lima).toISOString();
  return { hoy: iso.slice(0, 10), ayer: new Date(lima - DIA_MS).toISOString().slice(0, 10), hora: iso.slice(11, 16) };
}

/** El viaje en curso; antes de salir, el primero. Al llegar la hora de retorno pasa al siguiente. */
export function viajeActual(viajes: SalidaConfirmada[], fecha: string, ahora: Date): SalidaConfirmada | null {
  const { hoy, hora } = enLima(ahora);
  const delDia = viajes.filter((s) => s.fecha === fecha).sort((a, b) => a.hora.localeCompare(b.hora));
  // Al día siguiente solo sigue vivo el último, que es el que cruza la medianoche
  if (fecha !== hoy) return delDia.at(-1) ?? null;
  let i = Math.max(0, delDia.findLastIndex((s) => s.hora <= hora));
  const actual = delDia[i];
  if (actual?.retorno && actual.retorno > actual.hora && actual.retorno <= hora && delDia[i + 1]) i += 1;
  return delDia[i] ?? null;
}

const compacta = (fecha: string) => fecha.replaceAll('-', '');
const destino = (idPedido: number) => `ped-${idPedido}`;
export const idDespacho = (idVehiculo: number, fecha: string) => `${fecha}-V${idVehiculo}`;

/** Un viaje nocturno de ayer manda hasta su retorno. Luego hoy, si hay salida o pedidos; si no, lo que quedó de ayer. */
export function elegirDia(salidas: SalidaConfirmada[], filas: FilaPedido[], ahora: Date): string | null {
  const { hoy, ayer, hora } = enLima(ahora);
  if (salidas.some((s) => s.fecha === ayer && s.retorno !== null && s.retorno <= s.hora && hora < s.retorno)) return ayer;
  const conPedidos = (dia: string) => filas.some((f) => f.fecha.trim() === compacta(dia));
  if (salidas.some((s) => s.fecha === hoy) || conPedidos(hoy)) return hoy;
  return conPedidos(ayer) ? ayer : null;
}

export interface Cierre { dispatchId: string; destinationId: string; result: string }

/** Pedidos que ya no se muestran: los entregó alguien, o este camión los cerró en otro día. */
export function yaCerrados(cierres: Cierre[], idVehiculo: number, idActual: string): Set<string> {
  return new Set(cierres.filter((c) => c.dispatchId !== idActual && (c.result === 'COMPLETA' || c.dispatchId.endsWith(`-V${idVehiculo}`)))
    .map((c) => c.destinationId));
}

/** Pedidos, cliente, dirección de entrega y productos pesados en el ERP (solo SELECT). */
export function pedidosQuery(ids: number[]): string {
  if (!ids.length || ids.length > 100 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647)) {
    throw new Error('Pedidos inválidos.');
  }
  const query = `SELECT p.id_pvt, RTRIM(p.pvt_numero) AS numero, p.pvt_fecreg AS fecha, p.id_analit, RTRIM(c.Ana_Descri) AS cliente,
      COALESCE(NULLIF(RTRIM(e.Ana_DirGui),''), NULLIF(RTRIM(e.Ana_DirDes),''), NULLIF(RTRIM(c.Ana_DirGui),''), RTRIM(c.ana_direcc1)) AS direccion,
      CASE WHEN u.Id_Dist<>'00' THEN RTRIM(u.ds_Nombre) END AS distrito,
      x.producto, x.unidades, x.kilos
    FROM dbGP_2024_GP.dbo.FA001020 p
    LEFT JOIN dbGP_2024_GP.dbo.MA001090 c ON c.Id_Analit=p.id_analit
    OUTER APPLY (SELECT TOP (1) a.Ana_DirGui, a.Ana_DirDes, a.id_Ubigeo FROM dbGP_2024_GP.dbo.MA001092 a
      WHERE a.Id_analit=p.id_analit AND a.Ana_DirCod=p.ana_dircod) e
    LEFT JOIN dbGP_2024_GP.dbo.MA001040 u ON u.Id_Ubigeo=COALESCE(e.id_Ubigeo, c.Id_Ubigeo)
    OUTER APPLY (SELECT RTRIM(COALESCE(NULLIF(RTRIM(m.pro_abrevi),''), m.pro_descri)) AS producto,
        CONVERT(float, SUM(w.unidades)) AS unidades, CONVERT(float, SUM(w.kilos)) AS kilos
      FROM dbGP_2024_GP.dbo.FA001021 d
      JOIN dbGP_2024_GP.dbo.MA001110 m ON m.id_producto=d.id_producto
      OUTER APPLY (SELECT SUM(y.Pro_Unid) AS unidades, SUM(y.Pes_Neto) AS kilos
        FROM dbGP_2024_GP.dbo.FA001022 y WHERE y.id_pvtdet=d.id_pvtdet) w
      WHERE d.id_pvt=p.id_pvt
      GROUP BY RTRIM(COALESCE(NULLIF(RTRIM(m.pro_abrevi),''), m.pro_descri))) x
    WHERE p.emp_codigo='003' AND p.st_anulado='0' AND p.id_pvt IN (${ids.join(',')})`;
  return `SELECT * FROM OPENQUERY(${ERP_LINKED_SERVER}, '${query.replaceAll("'", "''")}')`;
}

type Ubicacion = Pick<ClientGeofence, 'clienteId' | 'otherCustomerIds' | 'geometry'>;

function centro(geometry: Ubicacion['geometry']): { latitude: number; longitude: number } {
  if (geometry.shape === 'circle') return { latitude: geometry.latitude, longitude: geometry.longitude };
  const n = geometry.vertices.length;
  return {
    latitude: geometry.vertices.reduce((suma, v) => suma + v.latitude, 0) / n,
    longitude: geometry.vertices.reduce((suma, v) => suma + v.longitude, 0) / n,
  };
}

/**
 * Con orden de despacho, solo los pedidos de esa orden (`deLaOrden`), los mismos que muestra la web.
 * Sin orden todavía, los de ese día que están en el camión. Lo que quedó cargado de otros días no se envía.
 */
export function armarDespacho(
  idVehiculo: number, fecha: string, salida: SalidaConfirmada | null, filas: FilaPedido[], pesos: Map<number, number>,
  ubicaciones: Ubicacion[], cierres: Cierre[] = [], deLaOrden: Set<number> | null = null,
): DespachoCelular {
  const id = idDespacho(idVehiculo, fecha);
  const cerrados = yaCerrados(cierres, idVehiculo, id);
  const paradas = new Map<string, ParadaCelular>();
  for (const fila of filas) {
    const parte = destino(fila.id_pvt);
    if (!(deLaOrden ? deLaOrden.has(fila.id_pvt) : fila.fecha.trim() === compacta(fecha)) || cerrados.has(parte)) continue;
    let parada = paradas.get(parte);
    if (!parada) {
      // Con dos geocercas del mismo cliente no se sabe cuál es la de esta entrega: manda la dirección
      const lugares = fila.id_analit === null ? [] : ubicaciones.filter(
        (u) => u.clienteId === fila.id_analit || u.otherCustomerIds?.includes(fila.id_analit!));
      const punto = lugares.length === 1 ? centro(lugares[0].geometry) : null;
      const [lugar] = elegirDirecciones([{ origen: 'ENTREGA', direccion: fila.direccion, distrito: fila.distrito, provincia: null, departamento: null }]);
      parada = {
        id: parte, clientId: fila.id_analit, name: fila.cliente?.trim() || 'Cliente sin nombre',
        address: lugar ? [lugar.direccion, lugar.distrito].filter(Boolean).join(', ') || null : null,
        latitude: punto?.latitude ?? null, longitude: punto?.longitude ?? null, orders: [],
      };
      paradas.set(parte, parada);
    }
    let pedido = parada.orders.find((o) => o.id === fila.id_pvt);
    if (!pedido) {
      pedido = { id: fila.id_pvt, number: fila.numero?.trim() || String(fila.id_pvt), weightKg: 0, products: [] };
      parada.orders.push(pedido);
    }
    if (fila.producto) pedido.products.push({ name: fila.producto.trim(), units: fila.unidades ?? 0, weightKg: fila.kilos ?? 0 });
  }
  for (const pedido of [...paradas.values()].flatMap((p) => p.orders)) {
    const pesado = pedido.products.reduce((suma, p) => suma + p.weightKg, 0);
    pedido.weightKg = Math.round((pesado || pesos.get(pedido.id) || 0) * 1000) / 1000;
  }
  return {
    id, date: fecha, number: salida && `OD-${salida.anio}-${String(salida.correlativo).padStart(4, '0')}`,
    departure: salida?.hora ?? null, returnTime: salida?.retorno ?? null, driver: salida?.chofer ?? null, assistant: salida?.auxiliar ?? null,
    stops: [...paradas.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id)),
  };
}
