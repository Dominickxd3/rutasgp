import assert from 'node:assert/strict';
import test from 'node:test';

import { clientIp } from './client-ip';

const ip = (directa: string, reenviada?: string) => clientIp({ ip: directa, headers: { 'x-forwarded-for': reenviada } });

test('detrás de IIS usa la IP que agregó el proxy, sin puerto, y no la que escriba el cliente', () => {
  assert.equal(ip('127.0.0.1', '200.1.2.3:51234'), '200.1.2.3');
  assert.equal(ip('::1', '9.9.9.9, 200.1.2.3'), '200.1.2.3');
  assert.equal(ip('::ffff:127.0.0.1', '[2800:200::1]:443'), '2800:200::1');
});

test('sin proxy ignora la cabecera; un valor extraño queda sin IP', () => {
  assert.equal(ip('::ffff:10.0.0.5', '9.9.9.9'), '10.0.0.5');
  assert.equal(ip('127.0.0.1'), '127.0.0.1');
  assert.equal(ip('127.0.0.1', '<script>'), null);
});
