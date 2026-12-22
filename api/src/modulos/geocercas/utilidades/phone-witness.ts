import { positionAt } from '../../dispositivosMoviles/utilidades/phone-companion';
import { distanceMeters, TOGETHER_RADIUS_M } from '../../dispositivosMoviles/utilidades/track-comparison';
import { ROUTE_METERS, type PlantEvent, type PlantPresence } from './plant-presence';

/** El camión estaciona pegado a la planta: más cerca que esto, el celular pudo irse sin él. */
const TRUCK_AWAY_METERS = 100;
const CONFIRMATIONS = 2;
const KEEP_MS = 15 * 60_000;

export interface WitnessReading {
  latitude: number;
  longitude: number;
  time: number; // epoch ms
  /** Metros hasta la planta; 0 dentro del polígono. */
  distance: number;
}

/**
 * Confirma antes la salida o llegada de un camión con el celular que va a bordo.
 * El camión reporta cada 1 o 2 minutos y el celular cada 10 segundos. Siempre hace falta
 * una lectura del propio camión que ya muestre el cruce, con el celular junto a ella.
 */
export class PhoneWitness {
  private phone: WitnessReading[] = [];

  add(readings: WitnessReading[]): void {
    const all = [...this.phone, ...readings].sort((a, b) => a.time - b.time);
    const newest = all.at(-1)?.time ?? 0;
    this.phone = all.filter((reading) => reading.time >= newest - KEEP_MS);
  }

  /** `truck` es la última lectura del camión; el evento sale solo si el celular lo respalda. */
  confirm(presence: PlantPresence, truck: WitnessReading): PlantEvent | null {
    const pending = presence.awaiting;
    if (!pending || pending.reading.time !== truck.time) return null;
    if (pending.type === 'SALIDA' && truck.distance < TRUCK_AWAY_METERS) return null;

    const beside = positionAt(this.phone.map((reading) => ({ ...reading, speedKmh: null })), truck.time);
    if (!beside) return null;
    const apart = distanceMeters({ ...beside, time: truck.time, speedKmh: null }, { ...truck, speedKmh: null });
    if (apart > TOGETHER_RADIUS_M) return null;

    const latest = this.phone.slice(-CONFIRMATIONS);
    const supports = latest.length === CONFIRMATIONS && latest.every((reading) =>
      (pending.type === 'SALIDA' ? reading.distance >= ROUTE_METERS : reading.distance === 0));
    return supports ? presence.confirm() : null;
  }
}
