import test from 'node:test';
import assert from 'node:assert/strict';
import { isBetterMatch, junctionGeometry, OsrmService } from './osrm.service';

test('empalme conserva geometrías originales y marca el enlace como estimado', async () => {
  const service = new OsrmService({get:(_key:string,fallback:unknown)=>fallback} as any);
  const parts = [
    {coordinates:[[-77,-12],[-77.001,-12]],kind:'matched',confidence:0.9},
    {coordinates:[[-77.002,-12],[-77.003,-12]],kind:'matched',confidence:0.8},
  ];
  (service as any).matchChunk=async()=>parts;
  service.estimateRoute=async()=>[[-77.001,-12],[-77.001,-12.001],[-77.002,-12]];
  const result=await service.matchSegments([[{latitude:-12,longitude:-77},{latitude:-12,longitude:-77.003}]]);
  assert.equal(result.length,3);
  assert.equal(result[1].role,'junction-estimate');
  assert.equal(result[1].kind,'estimated');
  assert.equal(result[1].confidence,null);
  assert.deepEqual(result[0],parts[0]);
  assert.deepEqual(result[2],parts[1]);
});

test('si OSRM no encuentra el empalme no añade una recta artificial', async () => {
  const service = new OsrmService({get:(_key:string,fallback:unknown)=>fallback} as any);
  (service as any).matchChunk=async()=>[
    {coordinates:[[-77,-12],[-77.001,-12]],kind:'matched',confidence:0.9},
    {coordinates:[[-77.002,-12],[-77.003,-12]],kind:'matched',confidence:0.8},
  ];
  service.estimateRoute=async()=>null;
  const result=await service.matchSegments([[{latitude:-12,longitude:-77},{latitude:-12,longitude:-77.003}]]);
  assert.equal(result.length,2);
  assert.ok(result.every(part=>part.role===undefined));
});

test('el empalme de un cruce no dibuja la vuelta a la manzana', () => {
  // Caso real BLH-779, 19/12/2026: extremos a 17 m y ruta en auto de 767 m
  const from: [number, number] = [-76.999861, -12.030172];
  const to: [number, number] = [-76.999709, -12.030142];
  const detour: [number, number][] = [from, [-76.998932, -12.032345], [-76.999877, -12.032748], [-77.000796, -12.030518], to];
  assert.deepEqual(junctionGeometry(from, to, detour), [from, to]);
});

test('un empalme largo con rodeo desproporcionado queda abierto y uno razonable se conserva', () => {
  const from: [number, number] = [-77, -12];
  const to: [number, number] = [-77.002, -12];
  assert.equal(junctionGeometry(from, to, [from, [-77, -12.01], to]), null);
  assert.equal(junctionGeometry(from, to, null), null);
  const road: [number, number][] = [from, [-77.001, -12.0002], to];
  assert.deepEqual(junctionGeometry(from, to, road), road);
});

const answer = (distances: Array<number | null>, meters: number, confidence = 0.9) => ({
  code: 'Ok',
  tracepoints: distances.map((distance) => (distance === null ? null : { matchings_index: 0, distance })),
  matchings: [{ confidence, distance: meters, geometry: { type: 'LineString', coordinates: [[meters, 0], [meters, 1]] } }],
});

const matchWith = async (responses: unknown[]) => {
  const service = new OsrmService({
    get: (key: string, fallback: unknown) => (key === 'osrm.baseUrl' ? 'http://osrm' : fallback),
  } as any);
  const urls: string[] = [];
  (service as any).fetchJson = async (url: string) => {
    urls.push(url);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  };
  const result = await service.matchSegments([[{ latitude: -12, longitude: -77 }, { latitude: -12.01, longitude: -77 }]]);
  return { result, urls };
};

test('una lectura movida a otra calle se vuelve a ajustar cerca de su posición GPS', async () => {
  // Caso real A4V-941, 19/12/2026: parada a 4 m de su avenida, dibujada a 75 m
  const { result, urls } = await matchWith([answer([1, 75, 24], 1200), answer([1, 4, 3], 1300)]);
  assert.equal(urls.length, 2);
  assert.match(urls[1], /radiuses=12;12&/);
  assert.equal(result[0].coordinates[0][0], 1300);
  assert.equal(result[0].kind, 'matched');
});

test('si el segundo ajuste no sirve, el tramo queda como estimado y no como confirmado', async () => {
  for (const second of [{ code: 'NoMatch' }, answer([1, null, 3], 1200), answer([1, 4, 3], 5000), new Error('HTTP 429')]) {
    const { result } = await matchWith([answer([1, 75, 24], 1200), second]);
    assert.equal(result[0].coordinates[0][0], 1200);
    assert.equal(result[0].kind, 'estimated');
  }
});

test('un ajuste cercano no hace una segunda consulta', async () => {
  const { result, urls } = await matchWith([answer([1, 20, 35], 1200)]);
  assert.equal(urls.length, 1);
  assert.equal(result[0].kind, 'matched');
  assert.equal(isBetterMatch(answer([40], 100) as any, answer([40], 100) as any), false);
});

test('un tramo con rodeo se divide y, si sigue igual, se dibujan las lecturas reales', async () => {
  const service = new OsrmService({
    get: (key: string, fallback: unknown) => (key === 'osrm.baseUrl' ? 'http://osrm' : fallback),
  } as any);
  // Caso real BPK-838, 19/12/2026: 1 081 m entre lecturas y 5 122 m por calles
  (service as any).fetchJson = async (url: string) =>
    (url.includes('/route/') ? { code: 'NoRoute' } : answer([1, 1, 1, 1, 1], 5122));
  const readings = [0, 1, 2, 3, 4].map((step) => ({ latitude: -12 - step * 0.0024, longitude: -77 }));
  const result = await service.matchSegments([readings]);
  const drawn = result.flatMap((part) => part.coordinates);
  assert.ok(result.every((part) => part.kind === 'estimated'));
  assert.ok(readings.every((r) => drawn.some(([x, y]) => x === r.longitude && y === r.latitude)));
  assert.equal(drawn.some(([x]) => x === 5122), false);
});
