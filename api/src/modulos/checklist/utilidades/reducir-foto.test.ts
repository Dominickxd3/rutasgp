import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';

import { esJpeg } from './inspeccion';
import { leerJpeg } from './pdf';
import { LADO_MAXIMO, reducirFoto } from './reducir-foto';

const foto = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#888888',
  noise: { type: 'gaussian', mean: 128, sigma: 20 } } });

test('reduce la foto, la endereza y conserva su fecha; el PDF la puede leer', async () => {
  const original = await foto(1920, 1440).withExif({ IFD0: { DateTime: '2026:12:22 14:51:00' } })
    .withMetadata({ orientation: 6 }).jpeg({ quality: 90 }).toBuffer();
  const reducida = await reducirFoto(original);
  assert.ok(esJpeg(reducida) && reducida.length < original.length / 2);
  const medidas = leerJpeg(reducida);
  assert.deepEqual([medidas?.ancho, medidas?.alto], [LADO_MAXIMO * 0.75, LADO_MAXIMO]);
  assert.ok((await sharp(reducida).metadata()).exif);
});

test('una foto pequeña no se agranda', async () => {
  const reducida = await reducirFoto(await foto(400, 300).jpeg({ quality: 95 }).toBuffer());
  assert.equal(leerJpeg(reducida)?.ancho, 400);
});

test('si no se puede reducir se guarda la recibida', async () => {
  const rara = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  assert.equal(await reducirFoto(rara), rara);
});
