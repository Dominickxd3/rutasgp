import assert from 'node:assert/strict';
import test from 'node:test';

import { LOGO } from '../../checklist/utilidades/logo';
import { pdfEntrega, type Comparacion, type EntregaGuardada } from './reporte-entrega';

const entrega: EntregaGuardada = {
  id: '0a000000-0000-4000-8000-000000000001', destinationId: 'ped-12', confirmedTimestamp: Date.UTC(2026, 11, 23, 21, 31), result: 'COMPLETA',
  clientId: '7', plate: 'EJE-001', receiverName: 'Persona de Ejemplo', notes: null, latitude: -12, longitude: -77, accuracyMeters: 16, lastKnown: null,
};
const pedido = { numero: '0012', cliente: 'BODEGA DE EJEMPLO', clienteId: 7 };
const sinGeocerca: Comparacion = { estado: 'SIN_GEOCERCA', metros: null, geocerca: null };
const foto = (tipo: string) => ({ id: tipo, tipo, datos: LOGO });
const texto = (...args: Parameters<typeof pdfEntrega>) => pdfEntrega(...args).toString('latin1');
const hojas = (pdf: string) => pdf.match(/\/Type \/Page /g)?.length;

test('la constancia lleva logo, fotos, firma y estado en una sola hoja', () => {
  const pdf = texto(entrega, pedido, sinGeocerca, [foto('FOTO_PRODUCTO'), foto('FIRMA'), foto('FOTO_GUIA')]);
  for (const parte of ['Entrega completa', '23/12/2026 \xb7 16:31', 'Fotograf\xeda 02', 'Cliente sin geocerca', '\xb116 metros', 'Sin observaciones']) {
    assert.ok(pdf.includes(parte), parte);
  }
  assert.ok(!pdf.includes('Fotograf\xeda 03'), 'la firma no cuenta como fotografía');
  assert.equal(pdf.match(/\/Subtype \/Image/g)?.length, 4);
  assert.equal(hojas(pdf), 1);
});

test('sin fotos ni firma lo dice, y muchas fotos con textos largos pasan de hoja sin perderse', () => {
  const vacia = texto(entrega, pedido, { ...sinGeocerca, estado: 'FUERA', metros: 85 }, []);
  assert.ok(vacia.includes('Fotos pendientes') && vacia.includes('Firma pendiente') && vacia.includes('a 85 m de la geocerca'));
  const larga = texto({ ...entrega, notes: 'observación '.repeat(40) + 'FINAL', result: 'RECHAZADA' }, pedido, sinGeocerca,
    Array.from({ length: 7 }, () => foto('FOTO_PRODUCTO')));
  assert.ok(larga.includes('Fotograf\xeda 07') && larga.includes('FINAL') && larga.includes('Entrega rechazada'));
  assert.ok(hojas(larga)! > 1);
});
