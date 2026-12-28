import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';
import { elegirDirecciones } from '../../geocercasClientes/utilidades/direccion-cliente';
import type { PuntoResuelto } from '../../puntosEntrega/puntos-entrega.module';
import type { TrasbordosDelCamion } from '../../trasbordos/trasbordos.module';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';

/** Pedidos de la orden de despacho del camión: sin orden no se envía nada. El orden de visita lo decide el chofer. */
export interface DespachoCelular {
  /** Estable durante el día, aunque se reabra la orden: con él la app guarda qué pedidos se cerraron. */
  id: string;
  number: string;
  date: string;
  departure: string;
  returnTime: string | null;
  driver: string;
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
  /** No va al local: se entrega a otro vehículo en un punto de encuentro. */
  transfer?: { to: 'CLIENTE' | 'AGENCIA'; agency: string | null; place: string | null };
  /** Placa del camión que lo trasbordó a este. */
  receivedFrom?: string;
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
  /** Código del local al que va el pedido y cuántos tiene el cliente en el ERP. */
  local?: string | null; locales?: number;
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

const destino = (idPedido: number) => `ped-${idPedido}`;
export const idDespacho = (idVehiculo: number, fecha: string) => `${fecha}-V${idVehiculo}`;

/** Un viaje nocturno de ayer manda hasta su retorno. Fuera de eso solo cuenta hoy. */
export function elegirDia(salidas: SalidaConfirmada[], ahora: Date): string | null {
  const { hoy, ayer, hora } = enLima(ahora);
  if (salidas.some((s) => s.fecha === ayer && s.retorno !== null && s.retorno <= s.hora && hora < s.retorno)) return ayer;
  return salidas.some((s) => s.fecha === hoy) ? hoy : null;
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
      NULLIF(RTRIM(p.ana_dircod),'') AS local, (SELECT COUNT(*) FROM dbGP_2024_GP.dbo.MA001092 z WHERE z.Id_analit=p.id_analit AND z.st_anulado='0') AS locales,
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

/** Solo los pedidos de la orden (`deLaOrden`), los mismos que muestra la web: lo demás que lleve el camión no se envía. */
export function armarDespacho(
  idVehiculo: number, fecha: string, salida: SalidaConfirmada, deLaOrden: Set<number>, filas: FilaPedido[], pesos: Map<number, number>,
  ubicaciones: Ubicacion[], cierres: Cierre[] = [],
  puntos: Map<number, PuntoResuelto> = new Map(), trasbordos?: Pick<TrasbordosDelCamion, 'previstos' | 'recibidos'>,
): DespachoCelular {
  const id = idDespacho(idVehiculo, fecha);
  const cerrados = yaCerrados(cierres, idVehiculo, id);
  const paradas = new Map<string, ParadaCelular>();
  for (const fila of filas) {
    const parte = destino(fila.id_pvt);
    if (!deLaOrden.has(fila.id_pvt) || cerrados.has(parte)) continue;
    let parada = paradas.get(parte);
    if (!parada) {
      const aprobado = puntos.get(fila.id_pvt)?.point ?? null;
      // Con dos geocercas, o varios locales, no se sabe si la geocerca es la de esta entrega: manda la dirección
      const lugares = fila.id_analit === null || (fila.locales ?? 0) > 1 ? [] : ubicaciones.filter(
        (u) => u.clienteId === fila.id_analit || u.otherCustomerIds?.includes(fila.id_analit!));
      const punto = aprobado ?? (lugares.length === 1 ? centro(lugares[0].geometry) : null);
      const [lugar] = elegirDirecciones([{ origen: 'ENTREGA', direccion: aprobado?.address ?? fila.direccion, distrito: aprobado?.address ? aprobado.district : fila.distrito, provincia: null, departamento: null }]);
      parada = {
        id: parte, clientId: fila.id_analit, name: fila.cliente?.trim() || 'Cliente sin nombre',
        // Con marcador la app navega por coordenadas; el nombre del punto le dice al chofer a qué local va
        address: [aprobado?.name, lugar && [lugar.direccion, lugar.distrito].filter(Boolean).join(', ')].filter(Boolean).join(' · ') || null,
        latitude: punto?.latitude ?? null, longitude: punto?.longitude ?? null, orders: [],
      };
      const previsto = trasbordos?.previstos.get(fila.id_pvt);
      if (previsto && previsto.to !== 'NINGUNO') {
        const { to, agency, place } = previsto;
        // Sin coordenadas: las del local del cliente llevarían al chofer a otro sitio
        Object.assign(parada, { transfer: { to, agency, place }, latitude: null, longitude: null,
          address: `Trasbordo ${to === 'AGENCIA' ? `a la agencia ${agency ?? ''}`.trim() : 'al camión del cliente'}${place ? ` · ${place}` : ''}` });
      }
      const origen = trasbordos?.recibidos.get(fila.id_pvt);
      if (origen) parada.receivedFrom = origen;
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
    id, date: fecha, number: `OD-${salida.anio}-${String(salida.correlativo).padStart(4, '0')}`,
    departure: salida.hora, returnTime: salida.retorno, driver: salida.chofer, assistant: salida.auxiliar,
    stops: [...paradas.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id)),
  };
}
