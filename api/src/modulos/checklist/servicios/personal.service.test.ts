import assert from 'node:assert/strict';
import test from 'node:test';
import type { ConfigService } from '@nestjs/config';

import type { DatabaseService } from '../../../baseDatos/database.service';
import { signMobileToken } from '../../../comun/autenticacion/mobile-token';
import type { FilaTrabajador } from '../utilidades/personal';
import { PersonalService } from './personal.service';

const secret = 'secreto-de-prueba';
const token = (extra: object = {}) =>
  `Bearer ${signMobileToken({ sub: 'a', name: 'A', deviceId: 'cel1', exp: Date.now() + 60_000, ...extra }, secret)}`;
const fila: FilaTrabajador = {
  dni: '00000001', nombres: 'Juan', apellido_paterno: 'Prueba', apellido_materno: 'Quispe',
  cargo: 'Conductor', area: 'COM DISTRIBUCION - 2020',
};

class ServicioPrueba extends PersonalService {
  consultados: string[] = [];
  filas: FilaTrabajador[] = [fila];
  constructor() {
    super({} as DatabaseService, { get: () => secret } as unknown as ConfigService);
  }
  protected override async consultar(dni: string) { this.consultados.push(dni); return this.filas; }
}
const estado = (codigo: number) => (e: { getStatus(): number }) => e.getStatus() === codigo;

test('exige una sesión vigente vinculada al celular', async () => {
  const servicio = new ServicioPrueba();
  for (const cabecera of [undefined, 'Bearer falso', token({ deviceId: undefined }), token({ exp: 1 })]) {
    await assert.rejects(servicio.identificar({ dni: '00000001' }, cabecera), estado(401));
  }
  assert.equal(servicio.consultados.length, 0);
});

test('devuelve a la persona de Distribución y oculta a las de otras áreas', async () => {
  const servicio = new ServicioPrueba();
  assert.equal((await servicio.identificar({ dni: '00000001' }, token())).persona?.apellidos, 'Prueba Quispe');
  servicio.filas = [{ ...fila, area: 'OTRA AREA' }];
  assert.deepEqual(await servicio.identificar({ dni: '00000001' }, token()), { persona: null });
});

test('valida el DNI y corta después de 20 consultas', async () => {
  const servicio = new ServicioPrueba();
  await assert.rejects(servicio.identificar({ dni: '123' }, token()), estado(400));
  for (let i = 0; i < 20; i += 1) await servicio.identificar({ dni: '00000001' }, token());
  await assert.rejects(servicio.identificar({ dni: '00000001' }, token()), estado(429));
  assert.equal(servicio.consultados.length, 20);
});
