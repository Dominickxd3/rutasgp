import type { RoadSegment } from '../../ajusteVial/servicios/osrm.service';
import { positionAt } from '../../dispositivosMoviles/utilidades/phone-companion';
import { distanceMeters, type TrackPoint } from '../../dispositivosMoviles/utilidades/track-comparison';

/** Mismo margen que usa el reconocimiento de «celular a bordo» para dos equipos en movimiento. */
const COMPANION_METERS = 250;
const MINIMUM_TOGETHER = 0.6;

export interface EstimatedRun {
  /** Posición del primer y del último tramo dentro de la lista. */
  first: number;
  last: number;
  from: number;
  to: number;
}

/** Tramos estimados seguidos, incluidos sus empalmes. No cruza un corte de señal: ese se cubre aparte. */
export function estimatedRuns(segments: RoadSegment[]): EstimatedRun[] {
  const runs: EstimatedRun[] = [];
  let current: EstimatedRun | null = null;
  segments.forEach(({ kind, from, to }, index) => {
    if (kind !== 'estimated' || from === undefined || to === undefined) {
      current = null;
      return;
    }
    if (current && from <= current.to) {
      current.last = index;
      current.to = Math.max(current.to, to);
      return;
    }
    current = { first: index, last: index, from, to };
    runs.push(current);
  });
  return runs.filter((run) => run.to > run.from);
}

/** Cada tramo del grupo por separado; los empalmes sin duración no necesitan cubrirse. */
export function splitRun(run: EstimatedRun, segments: RoadSegment[]): EstimatedRun[] {
  return segments.slice(run.first, run.last + 1)
    .map(({ from, to }, offset) => ({ first: run.first + offset, last: run.first + offset, from: from!, to: to! }))
    .filter((part) => part.to > part.from);
}

/** ¿Las lecturas del camión dentro del tramo también estaban junto al celular? */
export function travelsWithTruck(truck: TrackPoint[], phone: TrackPoint[]): boolean {
  const compared = truck
    .map((point) => ({ point, position: positionAt(phone, point.time) }))
    .filter((item) => item.position !== null);
  const together = compared.filter(({ point, position }) =>
    distanceMeters({ ...position!, time: point.time, speedKmh: null }, point) <= COMPANION_METERS);
  return compared.length > 0 && together.length / compared.length >= MINIMUM_TOGETHER;
}

/** Cambia cada grupo de tramos estimados por el camino registrado por el celular. */
export function replaceRuns(segments: RoadSegment[], replacements: Map<EstimatedRun, RoadSegment[]>): RoadSegment[] {
  const byFirst = new Map([...replacements].map(([run, road]) => [run.first, { run, road }]));
  const output: RoadSegment[] = [];
  for (let index = 0; index < segments.length; index += 1) {
    const found = byFirst.get(index);
    if (!found) {
      output.push(segments[index]);
      continue;
    }
    output.push(...found.road);
    index = found.run.last;
  }
  return output;
}
