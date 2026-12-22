import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { AccessAuditService } from '../../accesoMovil/mobile-auth.module';
import { CambiosService } from './cambios.service';
import { ConectadosService } from './conectados.service';
import { PresenciaService } from './presencia.service';

const MINUTO = 60_000;

test('la salida se anota una vez, a los 5 minutos sin contacto y con la hora del último contacto', async () => {
  const anotado: string[] = [];
  const auditoria = { registrarPresencia: async (accion: string, cuenta: string, _ip: null, _detalle: string, hace: number) => {
    anotado.push(`${accion} ${cuenta} ${hace}`); return true;
  } } as unknown as AccessAuditService;
  const conectados = new ConectadosService();
  const presencia = new PresenciaService(conectados, auditoria, new CambiosService());

  conectados.visto('pestana-1', 'ana', 'Ana', 0);
  conectados.visto('pestana-2', 'ana', 'Ana', MINUTO);
  await presencia.revisar(5 * MINUTO);
  assert.deepEqual(anotado, [], 'una pestaña sigue dentro del plazo');
  await presencia.revisar(6 * MINUTO + 1_000);
  await presencia.revisar(9 * MINUTO);
  assert.deepEqual(anotado, ['SALIDA ana 301']);
});
