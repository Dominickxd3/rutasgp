import assert from 'node:assert/strict';
import test from 'node:test';

import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';
import { armarDespacho, elegirDia, pedidosQuery, viajeActual, type FilaPedido, type SalidaConfirmada } from '../utilidades/despacho-celular';
import { DespachoCelularService } from './despacho-celular.service';

const salida = (cambios: Partial<SalidaConfirmada> = {}): SalidaConfirmada => ({
  despacho: 90, anio: 2026, correlativo: 12, fecha: '2026-12-23', hora: '05:00', retorno: '15:00', chofer: 'Chofer de Prueba', auxiliar: null, ...cambios,
});
const fila = (cambios: Partial<FilaPedido> = {}): FilaPedido => ({
  id_pvt: 1, numero: '00001', fecha: '20261223', id_analit: 7, cliente: 'Cliente B', direccion: 'Av. Uno 123', distrito: 'COMAS',
  producto: 'Pollo', unidades: 10, kilos: 20.5, ...cambios,
});
const lugar = (clienteId: number, otherCustomerIds: number[] = []) => ({
  clienteId, otherCustomerIds, geometry: { shape: 'circle', latitude: -12, longitude: -77, radius: 50 },
}) as unknown as ClientGeofence;
const lima = (texto: string) => new Date(`${texto}:00-05:00`);

test('elige el día: el viaje nocturno manda hasta que regresa y basta con tener pedidos', () => {
  const nocturna = salida({ fecha: '2026-12-22', hora: '20:00', retorno: '06:00' });
  const ayer = fila({ fecha: '20261222' });
  assert.equal(elegirDia([nocturna, salida()], [ayer, fila()], lima('2026-12-23T04:00')), '2026-12-22');
  assert.equal(elegirDia([nocturna], [ayer, fila()], lima('2026-12-23T06:30')), '2026-12-23');
  assert.equal(elegirDia([], [fila()], lima('2026-12-23T22:00')), '2026-12-23');
  assert.equal(elegirDia([salida()], [], lima('2026-12-23T08:00')), '2026-12-23');
  assert.equal(elegirDia([], [ayer], lima('2026-12-23T08:00')), null);
  assert.equal(elegirDia([salida({ fecha: '2026-12-22' })], [ayer], lima('2026-12-23T08:00')), null);
  assert.equal(elegirDia([], [fila({ fecha: '20261220' })], lima('2026-12-23T08:00')), null);
});

test('con varios viajes en el día muestra el que toca', () => {
  const viajes = [salida({ hora: '14:00', retorno: '19:00', chofer: 'Segundo' }), salida({ hora: '05:00', retorno: '12:00', chofer: 'Primero' })];
  const de = (hora: string, dia = '2026-12-23') => viajeActual(viajes, '2026-12-23', lima(`${dia}T${hora}`))?.chofer;
  assert.deepEqual([de('04:00'), de('08:00'), de('12:30'), de('15:00'), de('22:00'), de('01:00', '2026-12-24')],
    ['Primero', 'Primero', 'Segundo', 'Segundo', 'Segundo', 'Segundo']);
  assert.equal(viajeActual([], '2026-12-23', lima('2026-12-23T08:00')), null);
});

test('una parada por pedido, con peso, dirección y ubicación, sin los de otros días', () => {
  const d = armarDespacho(5, '2026-12-23', salida(), [
    fila(), fila({ producto: 'Pavo', unidades: 1, kilos: 9.5 }), fila({ id_pvt: 2, numero: '00002' }),
    fila({ id_pvt: 4, id_analit: 8, cliente: 'Cliente A', producto: null, unidades: null, kilos: null, distrito: 'CHACHAPOYAS' }),
    fila({ id_pvt: 5, fecha: '20261222' }), fila({ id_pvt: 6, fecha: '20261220' }),
  ], new Map([[4, 33]]), [lugar(99, [7])]);
  assert.equal(d.number, 'OD-2026-0012');
  assert.deepEqual(d.stops.map((s) => [s.id, s.name]), [['ped-4', 'Cliente A'], ['ped-1', 'Cliente B'], ['ped-2', 'Cliente B']]);
  assert.deepEqual(d.stops.map((s) => s.orders[0].weightKg), [33, 30, 20.5]);
  assert.deepEqual(d.stops.slice(0, 2).map((s) => s.address), ['Av. Uno 123', 'Av. Uno 123, COMAS']);
  assert.deepEqual(d.stops.slice(0, 2).map((s) => s.latitude), [null, -12]);
});

test('sin orden confirmada llegan los pedidos, y confirmarla no cambia el identificador', () => {
  const antes = armarDespacho(5, '2026-12-23', null, [fila()], new Map(), []);
  assert.deepEqual([antes.stops.length, antes.driver, antes.number], [1, null, null]);
  assert.equal(antes.id, armarDespacho(5, '2026-12-23', salida(), [fila()], new Map(), []).id);
});

test('quita lo cerrado otro día, deja lo cerrado hoy y permite reasignar lo no entregado', () => {
  const cierre = (dispatchId: string, result: string) => ({ dispatchId, result, destinationId: 'ped-1' });
  const quedan = (...cierres: ReturnType<typeof cierre>[]) => armarDespacho(5, '2026-12-23', null, [fila()], new Map(), [], cierres).stops.length;
  assert.equal(quedan(cierre('2026-12-23-V5', 'COMPLETA')), 1);
  assert.equal(quedan(cierre('2026-12-22-V5', 'NO_REALIZADA')), 0);
  assert.equal(quedan(cierre('2026-12-23-V9', 'NO_REALIZADA')), 1);
  assert.equal(quedan(cierre('2026-12-23-V9', 'COMPLETA')), 0);
});

test('con dos geocercas del mismo cliente no adivina la ubicación', () => {
  assert.equal(armarDespacho(5, '2026-12-23', null, [fila()], new Map(), [lugar(7), lugar(7)]).stops[0].latitude, null);
});

test('solo acepta identificadores numéricos en la consulta al ERP', () => {
  assert.throws(() => pedidosQuery([]));
  assert.throws(() => pedidosQuery(["1) OR (1=1" as unknown as number]));
  assert.match(pedidosQuery([1, 2]), /IN \(1,2\)/);
});

class Servicio extends DespachoCelularService {
  consultas = 0; cae = false; filasSalida = [salida()];
  constructor() { super(null as never); }
  protected override async salidas() { return this.filasSalida; }
  ids = [1];
  protected override async carga() { return new Map(this.ids.map((id) => [id, 20])); }
  protected override async cierres() { return []; }
  protected override async pedidosDeLaOrden() { return this.orden; }
  orden = [1];
  protected override async consultarErp() { this.consultas += 1; if (this.cae) throw new Error('ERP caído'); return this.erp; }
  erp = [fila()];
}

test('con orden de despacho llegan solo sus pedidos, aunque el camión tenga más cargados', async () => {
  const s = new Servicio();
  s.ids = Array.from({ length: 16 }, (_, i) => i + 1);
  s.orden = [3, 5, 7, 9, 16];
  s.erp = s.ids.map((id) => fila({ id_pvt: id, fecha: id > 10 ? '20261222' : '20261223' }));
  const ids = async (hora: string) => (await s.leer(1, [], lima(`2026-12-23T${hora}`)))?.stops.map((p) => Number(p.id.slice(4))).sort((a, b) => a - b);
  assert.deepEqual(await ids('08:00'), s.orden);
  // Aún sin orden: los de hoy que están en el camión
  s.filasSalida = [];
  assert.deepEqual(await ids('08:01'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('no repite la consulta al ERP y, si se cae, usa lo leído o avisa que no sabe', async () => {
  const s = new Servicio();
  const base = lima('2026-12-23T08:00');
  await s.leer(1, [], base);
  assert.equal((await s.leer(1, [], new Date(base.getTime() + 60_000)))?.stops.length, 1);
  assert.equal(s.consultas, 1);
  s.cae = true;
  assert.equal((await s.leer(1, [], new Date(base.getTime() + 600_000)))?.stops.length, 1);
  const nuevo = new Servicio(); nuevo.cae = true;
  assert.equal(await nuevo.leer(1, [], base), undefined);
  nuevo.filasSalida = []; nuevo.ids = [];
  assert.equal(await nuevo.leer(1, [], base), null);
});
