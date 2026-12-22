/**
 * Decide cuándo un camión o celular sale de la planta y cuándo vuelve.
 *
 * La línea del polígono sola no basta: los camiones estacionan a 1 m de ella y los
 * GPS saltan. Por eso entrar y salir usan condiciones distintas (histéresis):
 *  - sale cuando se aleja de verdad, y la hora es la lectura más cercana al cruce;
 *  - vuelve cuando entra al polígono o se queda junto a él, y la hora es la de llegada.
 */

/** Hasta aquí cuenta como planta: el 98 % de las lecturas quietas está a 10 m o menos. */
export const PLANT_EDGE_METERS = 30;
/** Menos que esto son maniobras o saltos del GPS: un celular bajo techo salta hasta 317 m. */
export const ROUTE_METERS = 500;
/** Junto a la planta, sin entrar al polígono, hay que quedarse: pasar por la calle no es volver. */
export const DWELL_SECONDS = 120;
/** Con más tiempo que esto entre dos lecturas, la hora del cruce es dudosa. */
const LONG_GAP_MS = 120_000;
/** Tras un silencio así (el recolector apagado de noche) la lectura en planta ya no sirve como inicio. */
const LOST_SIGNAL_MS = 3_600_000;
const CONFIRMATIONS = 2;

export interface PresenceReading {
  id: number;
  time: number; // epoch ms
  /** Metros hasta la planta; 0 dentro del polígono. */
  distance: number;
  geofenceId: string | null;
}

export interface PlantEvent {
  type: 'SALIDA' | 'ENTRADA';
  /** Lectura real más cercana al cruce; su hora es la del evento. */
  reading: PresenceReading;
  /** Solo si el GPS calló durante el cruce: ocurrió en algún momento de este intervalo (epoch ms). */
  window: { from: number; to: number } | null;
}

/**
 * Estacionado, el GPS reporta cada 5 a 20 min y la última lectura en planta puede ser
 * vieja; al arrancar reporta enseguida, así que una primera lectura cercana marca mejor la salida.
 */
function departure(inside: PresenceReading, outside: PresenceReading): PlantEvent {
  const silence = outside.time - inside.time;
  if (silence <= LONG_GAP_MS) return { type: 'SALIDA', reading: inside, window: null };
  if (outside.distance < ROUTE_METERS) return { type: 'SALIDA', reading: outside, window: null };
  return {
    type: 'SALIDA',
    reading: silence > LOST_SIGNAL_MS ? outside : inside,
    window: { from: inside.time, to: outside.time },
  };
}

function arrivalEvent(inside: PresenceReading, outside: PresenceReading | null): PlantEvent {
  const long = outside !== null && inside.time - outside.time > LONG_GAP_MS;
  return { type: 'ENTRADA', reading: inside, window: long ? { from: outside.time, to: inside.time } : null };
}

export class PlantPresence {
  private lastTime: number;
  private lastInside: PresenceReading | null = null;
  private lastOutside: PresenceReading | null = null;
  private firstOutside: PresenceReading | null = null;
  private arrival: { first: PresenceReading; outside: PresenceReading | null; readings: number; covered: number } | null = null;
  private farReadings = 0;

  /** `inPlant` nulo: aún no se sabe y lo decide la primera lectura, sin generar una salida. */
  constructor(private inPlant: boolean | null, since = Number.NEGATIVE_INFINITY) {
    this.lastTime = since;
  }

  get place(): 'PLANTA' | 'CERCA' | 'RUTA' | null {
    if (this.inPlant === null) return null;
    if (!this.inPlant) return 'RUTA';
    return this.firstOutside ? 'CERCA' : 'PLANTA';
  }

  /** Cruce visto en una lectura que todavía espera confirmación. */
  get awaiting(): { type: PlantEvent['type']; reading: PresenceReading } | null {
    if (this.inPlant && this.firstOutside && this.lastInside && this.lastOutside) {
      return { type: 'SALIDA', reading: this.lastOutside };
    }
    return this.inPlant === false && this.arrival && this.lastInside
      ? { type: 'ENTRADA', reading: this.lastInside }
      : null;
  }

  /** Da por confirmado el cruce pendiente. El evento y su hora son los mismos que daría la espera. */
  confirm(): PlantEvent | null {
    const type = this.awaiting?.type;
    if (!type) return null;
    return type === 'SALIDA' ? this.leave() : this.arrive();
  }

  /** Procesa una lectura en orden de tiempo. Las repetidas o atrasadas se ignoran. */
  next(reading: PresenceReading): PlantEvent | null {
    if (reading.time <= this.lastTime) return null;
    this.lastTime = reading.time;
    const near = reading.distance <= PLANT_EDGE_METERS;
    this.inPlant ??= near;
    const event = this.inPlant ? this.watchDeparture(reading, near) : this.watchArrival(reading, near);
    if (near) this.lastInside = reading;
    else this.lastOutside = reading;
    return event;
  }

  private watchDeparture(reading: PresenceReading, near: boolean): PlantEvent | null {
    if (near) {
      this.firstOutside = null;
      this.farReadings = 0;
      return null;
    }
    this.firstOutside ??= reading;
    this.farReadings = reading.distance >= ROUTE_METERS ? this.farReadings + 1 : 0;
    return this.farReadings < CONFIRMATIONS ? null : this.leave();
  }

  private leave(): PlantEvent | null {
    const event = this.lastInside && this.firstOutside ? departure(this.lastInside, this.firstOutside) : null; // Nunca se le vio en planta: no se inventa una salida.
    this.inPlant = false;
    this.firstOutside = null;
    this.farReadings = 0;
    return event;
  }

  private watchArrival(reading: PresenceReading, near: boolean): PlantEvent | null {
    if (!near) {
      this.arrival = null;
      return null;
    }
    this.arrival ??= { first: reading, outside: this.lastOutside, readings: 0, covered: 0 };
    this.arrival.readings += 1;
    if (reading.distance === 0) this.arrival.covered += 1;
    const stayed = reading.time - this.arrival.first.time >= DWELL_SECONDS * 1_000;
    if (this.arrival.covered < CONFIRMATIONS && !(stayed && this.arrival.readings >= CONFIRMATIONS)) return null;

    return this.arrive();
  }

  private arrive(): PlantEvent | null {
    const event = this.arrival && arrivalEvent(this.arrival.first, this.arrival.outside);
    this.inPlant = true;
    this.arrival = null;
    return event;
  }
}
