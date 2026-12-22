import assert from 'node:assert/strict';
import { createSign, generateKeyPairSync } from 'node:crypto';
import test from 'node:test';

import { verificarIdTokenGoogle } from './google-id-token';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const llaves = async () => [{ ...publicKey.export({ format: 'jwk' }), kid: 'prueba' }];
const parte = (valor: object) => Buffer.from(JSON.stringify(valor)).toString('base64url');

function emitir(iat: number): string {
  const cuerpo = `${parte({ alg: 'RS256', kid: 'prueba' })}.${parte({
    iss: 'https://accounts.google.com', aud: 'web', iat, exp: iat + 3_600, email: 'ana@example.com', email_verified: true, sub: '1',
  })}`;
  return `${cuerpo}.${createSign('RSA-SHA256').update(cuerpo).sign(privateKey, 'base64url')}`;
}

test('acepta el token de Google aunque el reloj del servidor vaya atrasado unos minutos', async () => {
  const ahora = 1_800_000_000;
  const verificar = (iat: number) => verificarIdTokenGoogle(emitir(iat), ['web'], llaves, ahora);
  assert.equal((await verificar(ahora + 69)).email, 'ana@example.com');
  await assert.rejects(verificar(ahora + 600), /aún no es válido/);
  await assert.rejects(verificar(ahora - 3_700), /venció/);
});
