import { distanceMeters } from '../../../utilidades/geo';
import type { HistoryResult } from '../../historial/tipos/history.types';

/**
 * Ubica cada lectura GPS sobre la línea ya ajustada a calles, para que el camión del
 * reproductor recorra la misma línea que se dibuja. No cambia las lecturas ni la ruta.
 */

/** Una lectura más lejos de la línea que esto no se lleva a ella: se muestra donde se midió. */
const MAX_OFFSET_METERS = 80;
/** Desvío normal del GPS y holgura entre lo avanzado en la línea y en línea recta. */
const GPS_SIGMA_METERS = 15;
const ADVANCE_SCALE_METERS = 40;
/** Un camión parado «baila» unos metros hacia atrás; más que eso sería volver por otra calle. */
const MAX_BACKWARD_METERS = 60;
const METERS_PER_DEGREE = 111_320;

interface Position { lat: number; lng: number }
interface Candidate { along: number; offset: number; part: number }

export interface RoadPath {
  /** Vértices de la línea, en orden de avance. */
  vertices: Position[];
  /** Metros desde el inicio hasta cada vértice. */
  along: number[];
  /** Avance de cada lectura sobre la línea (null = lejos de ella) y tramo al que pertenece. */
  readings: Array<Candidate | null>;
}

type RoadSegments = NonNullable<HistoryResult['roadSegments']>;

export function buildRoadPath(points: Position[], segments: RoadSegments | undefined): RoadPath | null {
  const vertices: Position[] = [];
  const along: number[] = [];
  const parts: number[] = [];
  let part = 0;
  for (const segment of segments ?? []) {
    segment.coordinates.forEach(([lng, lat], index) => {
      const previous = vertices.at(-1);
      const step = previous ? meters(previous, { lat, lng }) : 0;
      if (previous && step === 0) return;
      // Entre dos tramos separados hay un corte: no se avanza de uno al otro
      if (index === 0 && step > ADVANCE_SCALE_METERS) part += 1;
      vertices.push({ lat, lng });
      along.push((along.at(-1) ?? 0) + step);
      parts.push(part);
    });
  }
  if (vertices.length < 2) return null;
  return { vertices, along, readings: chooseReadings(points, vertices, along, parts) };
}

/** Posición sobre la línea a cierta distancia del inicio. */
export function pointAlong(path: RoadPath, distance: number): Position {
  const { vertices, along } = path;
  let low = 0;
  let high = vertices.length - 2;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (along[middle] <= distance) low = middle; else high = middle - 1;
  }
  const span = along[low + 1] - along[low];
  const ratio = span ? Math.min(1, Math.max(0, (distance - along[low]) / span)) : 0;
  return mix(vertices[low], vertices[low + 1], ratio);
}

export function mix(a: Position, b: Position, ratio: number): Position {
  return { lat: a.lat + (b.lat - a.lat) * ratio, lng: a.lng + (b.lng - a.lng) * ratio };
}

function meters(a: Position, b: Position): number {
  return distanceMeters({ latitude: a.lat, longitude: a.lng }, { latitude: b.lat, longitude: b.lng });
}

/**
 * Si el camión pasa dos veces por la misma calle, la más cercana no basta: se elige la
 * secuencia completa cuyo avance sobre la línea concuerda con lo que avanzó el GPS.
 */
function chooseReadings(points: Position[], vertices: Position[], along: number[], parts: number[]): RoadPath['readings'] {
  const chosen: RoadPath['readings'] = points.map(() => null);
  interface Node { candidate: Candidate; index: number; cost: number; previous: Node | null }
  let nodes: Node[] = [];
  points.forEach((point, index) => {
    const candidates = candidatesFor(point, vertices, along, parts);
    if (!candidates.length) return;
    const from = nodes[0] ? points[nodes[0].index] : null;
    const straight = from ? meters(from, point) : 0;
    nodes = candidates.map((candidate) => {
      let best: Node | null = null;
      let bestCost = nodes.length ? Infinity : 0;
      for (const node of nodes) {
        const advance = candidate.along - node.candidate.along;
        const jump = candidate.part > node.candidate.part;
        const cost = node.cost + (jump ? 1
          : Math.abs(advance - straight) / ADVANCE_SCALE_METERS + (advance < -MAX_BACKWARD_METERS ? 1_000 : 0));
        if (cost < bestCost) { best = node; bestCost = cost; }
      }
      return { candidate, index, previous: best, cost: bestCost + (candidate.offset / GPS_SIGMA_METERS) ** 2 };
    });
  });
  let node: Node | null = nodes.reduce<Node | null>((best, item) => (!best || item.cost < best.cost ? item : best), null);
  for (; node; node = node.previous) chosen[node.index] = node.candidate;
  return chosen;
}

/** Puntos de la línea más cercanos a la lectura: uno por cada vez que la ruta pasa cerca. */
function candidatesFor(point: Position, vertices: Position[], along: number[], parts: number[]): Candidate[] {
  const metersPerLng = METERS_PER_DEGREE * Math.cos((point.lat * Math.PI) / 180);
  const found: Candidate[] = [];
  let lastEdge = -2;
  let lastRatio = 0;
  for (let edge = 0; edge < vertices.length - 1; edge += 1) {
    if (parts[edge] !== parts[edge + 1]) continue;
    const ax = (vertices[edge].lng - point.lng) * metersPerLng;
    const ay = (vertices[edge].lat - point.lat) * METERS_PER_DEGREE;
    const dx = (vertices[edge + 1].lng - point.lng) * metersPerLng - ax;
    const dy = (vertices[edge + 1].lat - point.lat) * METERS_PER_DEGREE - ay;
    const length = dx * dx + dy * dy;
    const ratio = length ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length)) : 0;
    const offset = Math.hypot(ax + dx * ratio, ay + dy * ratio);
    if (offset > MAX_OFFSET_METERS) continue;
    const candidate = { along: along[edge] + (along[edge + 1] - along[edge]) * ratio, offset, part: parts[edge] };
    // Si lo más cercano es el vértice final, el tramo siguiente todavía puede acercarse más;
    // si es el inicial, ya se contó con el tramo anterior. Así queda un punto por pasada
    const joined = edge === lastEdge + 1;
    if (!joined || ratio > 0) {
      if (joined && lastRatio === 1) found.pop();
      found.push(candidate);
    }
    lastEdge = edge;
    lastRatio = ratio;
  }
  return found.length > 12 ? found.sort((a, b) => a.offset - b.offset).slice(0, 12) : found;
}
