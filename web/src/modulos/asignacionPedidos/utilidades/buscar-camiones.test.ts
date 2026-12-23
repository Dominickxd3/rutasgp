import assert from 'node:assert/strict';
import test from 'node:test';
import { buscarCamiones } from './buscar-camiones';

const camion = (placa: string, pedidos_a_bordo: number) => ({ id_vehiculo: 1, placa, activo: true, pedidos_a_bordo });
const flota = [camion('BXU-791', 17), camion('A4V-941', 0), camion('BXU-932', 11)];
const placas = (texto: string, carga: Parameters<typeof buscarCamiones>[2]) => buscarCamiones(flota, texto, carga).map(({ placa }) => placa);

test('busca la placa sin guion y ordena por placa', () => {
  assert.deepEqual(placas('', 'todos'), ['A4V-941', 'BXU-791', 'BXU-932']);
  assert.deepEqual(placas('bxu7', 'todos'), ['BXU-791']);
});

test('separa los camiones con carga y sin carga', () => {
  assert.deepEqual(placas('', 'vacios'), ['A4V-941']);
  assert.deepEqual(placas('', 'cargados'), ['BXU-791', 'BXU-932']);
});
