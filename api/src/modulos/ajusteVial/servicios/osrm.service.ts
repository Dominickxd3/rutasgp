import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { gpsDistanceMeters } from '../../../comun/gps/stop-detection';

export interface OsrmPoint {
  id?: number;
  latitude: number;
  longitude: number;
  gpsDate?: Date;
}

export interface RoadSegment {
  coordinates: [number, number][];
  kind: 'matched' | 'estimated';
  confidence: number | null;
  role?: 'junction-estimate' | 'phone-cover';
  /** Hora (epoch ms) de la primera y la última lectura que cubre el tramo, si se conocen. */
  from?: number;
  to?: number;
  evidence?: { version:string; inputPositionIds: Array<number|null>; discardedPositionIds:Array<number|null>; parameters:unknown; response:unknown; status:string };
}

interface OsrmGeometry {
  type: 'LineString';
  coordinates: [number, number][];
}

export interface MatchResponse {
  code: string;
  tracepoints?: Array<{ matchings_index: number; distance?: number } | null>;
  data_version?: string;
  matchings?: Array<{ confidence?: number; distance?: number; geometry?: OsrmGeometry }>;
}

interface RouteResponse {
  code: string;
  routes?: Array<{ geometry?: OsrmGeometry }>;
}

/**
 * OSRM busca calles hasta a tres veces el radio enviado: con 35 m puede mover una
 * lectura 105 m. Caso real: una parada a 4 m de su avenida dibujada en otra calle a 75 m.
 */
const OSRM_SEARCH_MULTIPLIER = 3;

/** Metros que el ajuste movió la lectura que quedó más lejos de su posición GPS. */
export function largestShift(payload: MatchResponse): number {
  return Math.max(0, ...(payload.tracepoints ?? []).map((point) => point?.distance ?? 0));
}

/** El segundo ajuste solo vale si acerca las lecturas sin perder ninguna ni inventar un rodeo. */
export function isBetterMatch(first: MatchResponse, second: MatchResponse): boolean {
  if (second.code !== 'Ok') return false;
  const lost = (payload: MatchResponse) => (payload.tracepoints ?? []).filter((point) => point === null).length;
  const meters = (payload: MatchResponse) =>
    (payload.matchings ?? []).reduce((sum, matching) => sum + (matching.distance ?? 0), 0);
  return lost(second) <= lost(first)
    && largestShift(second) < largestShift(first)
    && meters(second) <= meters(first) * 1.5;
}

/** El trazado por calles es mucho más largo que el camino entre las propias lecturas GPS. */
export function isDetour(points: OsrmPoint[], payload: MatchResponse): boolean {
  const observed = points.slice(1).reduce((sum, point, index) => sum + gpsDistanceMeters(points[index], point), 0);
  const routed = (payload.matchings ?? []).reduce((sum, matching) => sum + (matching.distance ?? 0), 0);
  return routed > observed * 1.8 + 300;
}

/** Horas de las lecturas extremas de un tramo; vacío si alguna no trae fecha. */
function timeRange(points: OsrmPoint[]): Pick<RoadSegment, 'from' | 'to'> {
  const from = points[0]?.gpsDate?.getTime();
  const to = points.at(-1)?.gpsDate?.getTime();
  return from === undefined || to === undefined ? {} : { from, to };
}

/** Dos ajustes de la misma lectura pueden separarse como máximo dos radios GPS. */
const SAME_READING_METERS = 70;

/**
 * Geometría para unir dos subtrazas contiguas sin inventar recorrido.
 * El ajuste vial puede dejar los extremos en calles distintas de un cruce, y la
 * ruta en auto entre ellos da la vuelta a la manzana (casos reales: 17 m → 767 m,
 * 61 m → 9 km). Ese rodeo no tiene lecturas GPS que lo respalden.
 */
export function junctionGeometry(
  from: [number, number],
  to: [number, number],
  route: [number, number][] | null,
): [number, number][] | null {
  const meters = (a: [number, number], b: [number, number]) =>
    gpsDistanceMeters({ longitude: a[0], latitude: a[1] }, { longitude: b[0], latitude: b[1] });
  const direct = meters(from, to);
  const routed = (route ?? []).slice(1).reduce((sum, point, index) => sum + meters(route![index], point), 0);

  if (direct <= SAME_READING_METERS) {
    return route && route.length > 1 && routed <= direct * 1.5 ? route : [from, to];
  }
  return route && route.length > 1 && routed <= direct * 3 ? route : null;
}

@Injectable()
export class OsrmService {
  private readonly logger = new Logger(OsrmService.name);
  private readonly cache = new Map<string, { expiresAt: number; payload: unknown }>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private activeRequests = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(private readonly config: ConfigService) {}

  async matchSegments(segments: OsrmPoint[][]): Promise<RoadSegment[]> {
    const results = await Promise.all(segments.map((segment) => this.matchSegment(segment)));
    return results.flat();
  }

  private async matchSegment(rawSegment: OsrmPoint[]): Promise<RoadSegment[]> {
      if (rawSegment.length < 2) return [];

      // Filtrar puntos estacionarios contiguos muy cercanos (< 8 metros)
      // para evitar saturar OSRM match con coordenadas idénticas y evitar "confidence: 0"
      const segment: OsrmPoint[] = [];
      for (const pt of rawSegment) {
        const last = segment[segment.length - 1];
        if (
          !last ||
          Math.abs(last.latitude - pt.latitude) > 0.00008 ||
          Math.abs(last.longitude - pt.longitude) > 0.00008
        ) {
          segment.push(pt);
        }
      }

      if (segment.length < 2) {
        // Si todos los puntos eran estacionarios en un solo lugar
        return [{
          coordinates: rawSegment.map((p) => [p.longitude, p.latitude]),
          kind: 'estimated',
          confidence: null,
        }];
      }

      const chunks = this.chunkWithOverlap(segment, this.config.get<number>('osrm.maxPoints', 10));
      const chunkResults = await Promise.all(
        chunks.map(async (chunk): Promise<RoadSegment[]> => {
          const matched = await this.matchChunk(chunk);
          if (matched.length > 0) return matched;
          return this.readingsLine(chunk);
        }),
      );
      const chunkSegments = chunkResults.flat();

      // Solo empalmar subtrazas del MISMO intervalo GPS continuo. La conexión
      // se devuelve separada y estimada, sin elevar su confianza a observada.
      const bridges = await Promise.all(chunkSegments.slice(1).map(async (next,index):Promise<RoadSegment|null> => {
        const previous=chunkSegments[index];
        const from=previous.coordinates.at(-1);
        const to=next.coordinates[0];
        if(!from || !to || (from[0]===to[0] && from[1]===to[1])) return null;
        const route=await this.estimateRoute(
          {longitude:from[0],latitude:from[1]},
          {longitude:to[0],latitude:to[1]},
        );
        const coordinates=junctionGeometry(from,to,route);
        if(!coordinates) return null;
        return {coordinates,kind:'estimated',confidence:null,role:'junction-estimate',
          ...(previous.to!==undefined && next.from!==undefined ? {from:previous.to,to:next.from} : {}),
          evidence:{version:'junction-v2',inputPositionIds:rawSegment.map(p=>p.id??null),
            discardedPositionIds:[],parameters:{from,to,service:'route'},
            response:{coordinates},status:'ESTIMATED_NOT_OBSERVED'}};
      }));
      const output:RoadSegment[]=[];
      chunkSegments.forEach((part,index)=>{
        if(index>0 && bridges[index-1]) output.push(bridges[index-1]!);
        output.push(part);
      });
      return output;
  }

  private readingsLine(points: OsrmPoint[]): RoadSegment[] {
    return [{
      coordinates: points.map((point) => [point.longitude, point.latitude]),
      kind: 'estimated',
      confidence: null,
      ...timeRange(points),
    }];
  }

  /**
   * Una sola lectura dudosa puede desviar el tramo completo. Se divide en mitades
   * para que el error quede aislado y el resto conserve su ajuste correcto.
   */
  private async matchHalves(points: OsrmPoint[]): Promise<RoadSegment[]> {
    const middle = Math.floor(points.length / 2);
    const halves = [points.slice(0, middle + 1), points.slice(middle)];
    const results = await Promise.all(halves.map(async (half) => {
      const matched = await this.matchChunk(half);
      return matched.length ? matched : this.readingsLine(half);
    }));
    return results.flat();
  }

  async estimateRoute(
    from: Pick<OsrmPoint, 'latitude' | 'longitude'>,
    to: Pick<OsrmPoint, 'latitude' | 'longitude'>,
  ): Promise<[number, number][] | null> {
    if (!this.config.get<boolean>('osrm.enabled', true)) return null;
    const baseUrl = this.config.get<string>('osrm.baseUrl', '').replace(/\/$/, '');
    if (!baseUrl) return null;
    const coordinates = `${from.longitude},${from.latitude};${to.longitude},${to.latitude}`;
    const url = `${baseUrl}/route/v1/driving/${coordinates}?overview=full&geometries=geojson`;
    try {
      const payload = await this.fetchJson<RouteResponse>(url);
      return payload.code === 'Ok' ? payload.routes?.[0]?.geometry?.coordinates ?? null : null;
    } catch (error) {
      this.logger.warn(`No se pudo estimar la ruta vial con OSRM: ${this.message(error)}`);
      return null;
    }
  }

  private async matchChunk(points: OsrmPoint[]): Promise<RoadSegment[]> {
    if (!this.config.get<boolean>('osrm.enabled', true)) return [];
    const baseUrl = this.config.get<string>('osrm.baseUrl', '').replace(/\/$/, '');
    if (!baseUrl) return [];
    const coordinates = points.map((point) => `${point.longitude},${point.latitude}`).join(';');
    const radius = this.config.get<number>('osrm.gpsRadiusMeters', 35);
    const timestamps = points
      .map((point) => (point.gpsDate ? Math.floor(point.gpsDate.getTime() / 1_000) : 0))
      .join(';');
    const hasTimestamps = points.every((p) => p.gpsDate);
    const matchUrl = (searchRadius: number) =>
      `${baseUrl}/match/v1/driving/${coordinates}` +
      (hasTimestamps ? `?timestamps=${timestamps}&` : '?') +
      `radiuses=${points.map(() => searchRadius).join(';')}&gaps=ignore&tidy=true&geometries=geojson&overview=full`;
    try {
      let payload = await this.fetchJson<MatchResponse>(matchUrl(radius));
      if (payload.code !== 'Ok') return [];
      let usedRadius = radius;
      if (largestShift(payload) > radius) {
        const strictRadius = Math.max(5, Math.round(radius / OSRM_SEARCH_MULTIPLIER));
        const strict = await this.fetchJson<MatchResponse>(matchUrl(strictRadius)).catch(() => null);
        if (strict && isBetterMatch(payload, strict)) {
          payload = strict;
          usedRadius = strictRadius;
        }
      }
      // Si alguna lectura sigue lejos de la calle dibujada, el tramo no se presenta como confirmado.
      const nearReadings = largestShift(payload) <= radius + 1;
      const detour = isDetour(points, payload);
      if ((detour || !nearReadings) && points.length > 3) return this.matchHalves(points);
      if (detour) return [];
      const minimumConfidence = this.config.get<number>('osrm.minimumConfidence', 0.35);
      return (payload.matchings ?? [])
        .map((matching, index) => ({
          matching,
          range: timeRange(points.filter((_, at) => payload.tracepoints?.[at]?.matchings_index === index)),
        }))
        .filter(({ matching }) => matching.geometry?.coordinates?.length)
        .map(({ matching, range }) => ({
          ...range,
          coordinates: matching.geometry!.coordinates,
          kind: nearReadings && (matching.confidence ?? 0) >= minimumConfidence ? ('matched' as const) : ('estimated' as const),
          confidence: matching.confidence ?? null,
          evidence: {
            version:'osrm-adapter-v4',
            inputPositionIds:points.map(point=>point.id??null),
            discardedPositionIds:points.filter((_,index)=>payload.tracepoints?.[index]===null).map(point=>point.id??null),
            parameters:{radius:usedRadius,maximumShiftMeters:Math.round(largestShift(payload)),minimumConfidence,gaps:'ignore',tidy:true,baseUrl},
            response:payload,
            status:nearReadings && (matching.confidence??0)>=minimumConfidence?'MATCHED_UNCORROBORATED':'UNCERTAIN',
          },
        }));
    } catch (error) {
      this.logger.warn(`Map matching OSRM no disponible: ${this.message(error)}`);
      return [];
    }
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const ttlMs = this.config.get<number>('osrm.cacheTtlMs', 600_000);
    const cached = this.cache.get(url);
    if (cached && cached.expiresAt > Date.now()) {
      // Caducidad deslizante: las mismas lecturas dan siempre el mismo ajuste, así que
      // un bloque que se sigue consultando (el recorrido de hoy) no se vuelve a pedir.
      cached.expiresAt = Date.now() + ttlMs;
      this.cache.delete(url);
      this.cache.set(url, cached);
      return cached.payload as T;
    }
    const existing = this.inFlight.get(url);
    if (existing) return existing as Promise<T>;

    const operation = this.fetchUncached<T>(url);
    this.inFlight.set(url, operation);
    try {
      const payload = await operation;
      this.cache.set(url, { expiresAt: Date.now() + ttlMs, payload });
      // Un día de toda la flota (camiones y celulares, en bloques de 10 lecturas) usa
      // varios miles de consultas; con menos espacio se repetirían siempre.
      // Se descarta la menos usada recientemente (el Map conserva el orden de uso).
      if (this.cache.size > 12_000) {
        const oldest = this.cache.keys().next().value as string | undefined;
        if (oldest) this.cache.delete(oldest);
      }
      return payload;
    } finally {
      this.inFlight.delete(url);
    }
  }

  private async fetchUncached<T>(url: string): Promise<T> {
    await this.acquireSlot();
    const timeoutMs = this.config.get<number>('osrm.timeoutMs', 8_000);
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'GrupoPecuario-Distribucion/1.0' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<T>;
    } finally {
      this.releaseSlot();
    }
  }

  private async acquireSlot(): Promise<void> {
    const maximum = this.config.get<number>('osrm.concurrency', 3);
    if (this.activeRequests < maximum) {
      this.activeRequests += 1;
      return;
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.activeRequests += 1;
  }

  private releaseSlot(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    this.waiters.shift()?.();
  }

  private chunkWithOverlap(points: OsrmPoint[], maximum: number): OsrmPoint[][] {
    const size = Math.max(2, maximum);
    const chunks: OsrmPoint[][] = [];
    for (let start = 0; start < points.length - 1; start += size - 1) {
      chunks.push(points.slice(start, start + size));
    }
    return chunks;
  }

  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'error desconocido';
  }
}
