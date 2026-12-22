import 'reflect-metadata';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import type { ConfigService } from '@nestjs/config';

import { FotoPerfilService } from './foto-perfil.service';
import type { WebAccessService } from './web-access.service';

const parte = (marca: number, datos: Buffer) => {
  const cabecera = Buffer.from([0xff, marca, 0, 0]);
  cabecera.writeUInt16BE(datos.length + 2, 2);
  return Buffer.concat([cabecera, datos]);
};
/** JPEG mínimo de 16×16; `anexo` va antes de la imagen y `cola` después del final. */
const jpeg = (relleno: number, { bytes = 20, anexo = Buffer.alloc(0), cola = Buffer.alloc(0), lado = 16 } = {}) => Buffer.concat([
  Buffer.from([0xff, 0xd8]), anexo, parte(0xc0, Buffer.from([8, lado >> 8, lado & 255, lado >> 8, lado & 255, 1, 1, 0x11, 0])),
  parte(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.alloc(bytes, relleno), Buffer.from([0xff, 0xd9]), cola,
]);
// La «cookie» de la prueba es el usuario; vacía = sin sesión
const build = (carpeta: string) => new FotoPerfilService(
  { current: async (cookie: string) => (cookie ? { username: cookie } : null) } as unknown as WebAccessService,
  { get: () => carpeta } as unknown as ConfigService,
);

test('cada persona guarda, ve y quita solo su foto', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'perfil-'));
  try {
    const fotos = build(carpeta);
    await fotos.guardar('ana', jpeg(1));
    await fotos.guardar('../../luis', jpeg(2));
    assert.deepEqual(await fotos.leer('ANA'), jpeg(1));
    assert.deepEqual(await fotos.leer('../../luis'), jpeg(2));
    assert.ok((await readdir(carpeta)).every((nombre) => /^[0-9a-f]{64}\.jpg$/.test(nombre)));
    await fotos.quitar('ana');
    assert.equal(await fotos.leer('ana'), null);
    assert.deepEqual(await fotos.leer('../../luis'), jpeg(2));
  } finally { await rm(carpeta, { recursive: true, force: true }); }
});

test('rechaza sin sesión, lo que no es una foto y si falta la carpeta', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'perfil-'));
  try {
    const fotos = build(carpeta);
    await assert.rejects(fotos.leer(''), /Inicia sesión/);
    await assert.rejects(fotos.guardar('', jpeg(1)), /Inicia sesión/);
    for (const malo of [Buffer.from('<script>alert(1)</script>'), jpeg(1).subarray(0, 10), jpeg(1, { bytes: 600 * 1024 }),
      jpeg(1, { cola: Buffer.from('MZ programa') }), jpeg(1, { lado: 5000 }), Buffer.from('ffd8ffd9', 'hex'), {}, undefined]) {
      await assert.rejects(fotos.guardar('ana', malo), /Solo se aceptan fotos JPG/);
    }
    assert.deepEqual(await readdir(carpeta), []);
    await assert.rejects(build('').guardar('ana', jpeg(1)), /aún no puede guardar/);
    assert.equal(await build('').leer('ana'), null);
  } finally { await rm(carpeta, { recursive: true, force: true }); }
});

test('guarda la foto sin los datos que venían escondidos', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'perfil-'));
  try {
    const fotos = build(carpeta);
    const anexo = Buffer.concat([parte(0xe1, Buffer.from('Exif GPS')), parte(0xfe, Buffer.from('<?php ?>'))]);
    await fotos.guardar('ana', jpeg(1, { anexo }));
    assert.deepEqual(await fotos.leer('ana'), jpeg(1));
  } finally { await rm(carpeta, { recursive: true, force: true }); }
});
