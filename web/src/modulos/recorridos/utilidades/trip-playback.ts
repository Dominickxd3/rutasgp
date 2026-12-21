import { buildRoadPath, mix, pointAlong, type RoadPath } from './road-path';
import type { HistoryResult, HistoryStop } from '../../historial/tipos/history.types';

/**
 * Reproductor del recorrido: usa solo las posiciones GPS ya guardadas (sin consultar
 * a Google). Entre dos lecturas normales el vehículo avanza por la línea ajustada a calles
 * que se ve en el mapa (en línea recta solo si esa línea aún no está); durante un
 * corte GPS no se inventan posiciones: se queda en la última lectura real, marcado «sin señal».
 */

export const PLAYBACK_SPEEDS = [1, 2, 4, 8] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];
/** A 1x, cada segundo real avanza un minuto del recorrido. */
export const TRIP_SECONDS_PER_SECOND = 60;
/** Lecturas más separadas que esto no se interpolan aunque no figuren como corte. */
export const MAX_INTERPOLATION_MS = 3 * 60_000;

export interface PlaybackPoint { t: number; lat: number; lng: number; heading: number | null; speed: number | null }
export interface PlaybackSpan { from: number; to: number }
export interface PlaybackStop extends PlaybackSpan { number: number }

export interface PlaybackTimeline {
  start: number;
  end: number;
  points: PlaybackPoint[];
  /** Cortes GPS (intervalos sin comunicación). */
  gaps: PlaybackSpan[];
  /** Paradas en orden cronológico, numeradas desde 1. */
  stops: PlaybackStop[];
  /** Línea ajustada a calles por la que avanza el camión. */
  road?: RoadPath | null;
}

export interface PlaybackPosition {
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  /** 'sin-senal': no hay lectura en este momento; se muestra la última conocida. */
  signal: 'gps' | 'sin-senal';
}

const time = (iso: string) => Date.parse(iso);

/** Paradas en orden cronológico: la numeración del mapa y del panel sale de aquí. */
export function orderedStops<T extends Pick<HistoryStop, 'start'>>(stops: readonly T[]): T[] {
  return [...stops].sort((a, b) => time(a.start) - time(b.start));
}

export function buildTimeline(result: Pick<HistoryResult, 'points' | 'gaps' | 'stops'>): PlaybackTimeline | null {
  const points = result.points
    .map((point) => ({ t: time(point.gpsDate), lat: point.latitude, lng: point.longitude, heading: point.heading, speed: point.speed }))
    .filter((point) => !Number.isNaN(point.t))
    .sort((a, b) => a.t - b.t);
  if (points.length === 0) return null;
  const gaps = result.gaps
    .map((gap) => ({ from: time(gap.from), to: time(gap.to) }))
    .filter((gap) => !Number.isNaN(gap.from) && !Number.isNaN(gap.to) && gap.to > gap.from)
    .sort((a, b) => a.from - b.from);
  const stops = orderedStops(result.stops)
    .map((stop, index) => ({ number: index + 1, from: time(stop.start), to: time(stop.end) }))
    .filter((stop) => !Number.isNaN(stop.from));
  return { start: points[0].t, end: points[points.length - 1].t, points, gaps, stops };
}

export function inGap(timeline: Pick<PlaybackTimeline, 'gaps'>, t: number): boolean {
  return timeline.gaps.some((gap) => t > gap.from && t < gap.to);
}

/** Agrega la línea del mapa: el camión del reproductor va por ella y no cruza entre calles. */
export function followRoad(timeline: PlaybackTimeline, segments: HistoryResult['roadSegments']): PlaybackTimeline {
  return { ...timeline, road: buildRoadPath(timeline.points, segments) };
}

/** Posición en el instante t (ms). */
export function positionAt(timeline: PlaybackTimeline, t: number): PlaybackPosition {
  const { points, road } = timeline;
  /** La lectura, llevada a la línea si está junto a ella. */
  const reading = (index: number) => {
    const on = road?.readings[index];
    return { ...pick(points[index]), ...(road && on ? pointAlong(road, on.along) : null) };
  };
  if (t <= points[0].t) return { ...reading(0), signal: 'gps' };
  const last = points[points.length - 1];
  if (t >= last.t) return { ...reading(points.length - 1), signal: 'gps' };
  // Búsqueda binaria: última lectura con t <= instante
  let low = 0;
  let high = points.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (points[middle].t <= t) low = middle; else high = middle - 1;
  }
  const before = points[low];
  const after = points[low + 1];
  if (before.t === t) return { ...reading(low), signal: 'gps' };
  if (inGap(timeline, t) || after.t - before.t > MAX_INTERPOLATION_MS) {
    return { ...reading(low), speed: null, signal: 'sin-senal' };
  }
  const ratio = (t - before.t) / (after.t - before.t);
  const from = road?.readings[low];
  const to = road?.readings[low + 1];
  return {
    ...(road && from && to && from.part === to.part
      ? pointAlong(road, from.along + (to.along - from.along) * ratio)
      : mix(reading(low), reading(low + 1), ratio)),
    heading: before.heading,
    speed: before.speed,
    signal: 'gps',
  };
}

function pick(point: PlaybackPoint): Omit<PlaybackPosition, 'signal'> {
  return { lat: point.lat, lng: point.lng, heading: point.heading, speed: point.speed };
}

/** Parada en curso en el instante t (su número), o null. */
export function stopAt(timeline: Pick<PlaybackTimeline, 'stops'>, t: number): number | null {
  return timeline.stops.find((stop) => t >= stop.from && t <= stop.to)?.number ?? null;
}

/** Posición relativa (0–100 %) de un instante en la barra del reproductor. */
export function timelinePercent(timeline: Pick<PlaybackTimeline, 'start' | 'end'>, t: number): number {
  const span = timeline.end - timeline.start;
  return span <= 0 ? 0 : Math.min(100, Math.max(0, ((t - timeline.start) / span) * 100));
}
