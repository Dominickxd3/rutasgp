import assert from 'node:assert/strict';
import test from 'node:test';

import { PhoneWitness, type WitnessReading } from './phone-witness';
import { PlantPresence } from './plant-presence';

/** Se aleja en línea recta: 0,001° de latitud ≈ 111 m. */
const at = (seconds: number, distance: number, longitude = -77): WitnessReading =>
  ({ latitude: -12 - distance / 111_195, longitude, time: seconds * 1_000, distance });
const feed = (presence: PlantPresence, reading: WitnessReading) =>
  presence.next({ id: reading.time, time: reading.time, distance: reading.distance, geofenceId: null });

test('con el celular a bordo la salida se confirma con una sola lectura del camión y la misma hora', () => {
  const [inside, outside] = [at(0, 0), at(60, 300)];
  const waiting = new PlantPresence(null);
  const early = new PlantPresence(null);
  for (const presence of [waiting, early]) {
    feed(presence, inside);
    assert.equal(feed(presence, outside), null);
  }
  const witness = new PhoneWitness();
  witness.add([at(50, 250), at(60, 300), at(70, 400)]);
  assert.equal(witness.confirm(early, outside), null); // el celular aún no se alejó
  witness.add([at(90, 550), at(100, 620)]);
  const event = witness.confirm(early, outside);
  feed(waiting, at(120, 700));
  assert.deepEqual(event, feed(waiting, at(180, 1_200)));
  assert.equal(event?.type, 'SALIDA');
  assert.equal(early.place, 'RUTA');
  assert.equal(feed(early, at(120, 700)), null); // no se repite
});

test('no confirma si el celular se fue sin el camión', () => {
  const left = [at(50, 40), at(60, 40), at(200, 600), at(210, 700)];
  const parked = new PlantPresence(null);
  feed(parked, at(0, 0));
  feed(parked, at(60, 40)); // estacionado junto a la planta
  const witness = new PhoneWitness();
  witness.add(left);
  assert.equal(witness.confirm(parked, at(60, 40)), null);

  const apart = new PlantPresence(null);
  feed(apart, at(0, 0));
  feed(apart, at(60, 300));
  const other = new PhoneWitness();
  other.add([at(50, 300, -77.01), at(70, 600, -77.01), at(80, 700, -77.01)]);
  assert.equal(other.confirm(apart, at(60, 300)), null);
  assert.equal(new PhoneWitness().confirm(apart, at(60, 300)), null);
});

test('la llegada se confirma cuando el celular también está dentro de la planta', () => {
  const presence = new PlantPresence(false);
  feed(presence, at(0, 900));
  assert.equal(feed(presence, at(60, 0)), null);
  const witness = new PhoneWitness();
  witness.add([at(50, 60), at(60, 0), at(70, 0)]);
  const event = witness.confirm(presence, at(60, 0));
  assert.equal(event?.type, 'ENTRADA');
  assert.equal(event?.reading.time, 60_000);
  assert.equal(presence.place, 'PLANTA');
});
