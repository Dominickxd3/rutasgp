import { BadRequestException,Injectable,Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { clockAheadMinutes,shiftMinutes } from '../../../comun/gps/clock-offset';
import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import type {
LiveStop,
LiveTrack,
LiveTrackPoint,MobileLiveResult
} from '../tipos/mobile-device.types';
import { OsrmService } from '../../ajusteVial/servicios/osrm.service';
import {
compareTracks,downsample,phoneVehicleIdentity,segmentsForMatching,trackKm,type TrackPoint,
} from '../utilidades/track-comparison';

import { leftPlace, travelTogetherPct } from '../utilidades/phone-companion';

/** Tiempo máximo que la consulta en vivo espera al ajuste a calles. */
const ROAD_WAIT_MS = 12_000;
/** Tramos ajustados que se conservan (toda la flota durante varios días). */
const MAX_SEGMENT_ROADS = 5_000;
/** Si OSRM falló en un tramo, no se reintenta antes de esto (se muestra estimado). */
const FAILED_RETRY_MS = 120_000;

type RoadParts = NonNullable<LiveTrack['road']>;

/** Recorrido de los celulares y su comparación con el camión. Solo lee. */
@Injectable()
export class MobileTrackingService {
  private readonly logger = new Logger(MobileTrackingService.name);

  /**
   * Ajuste a calles por tramo. Un tramo terminado no cambia, así que se ajusta una
   * sola vez; solo el último tramo del día, que sigue creciendo, se vuelve a ajustar
   * (y OsrmService ya tiene en caché sus bloques anteriores).
   */
  private readonly segmentRoads = new Map<string, RoadParts>();
  private readonly segmentJobs = new Map<string, Promise<void>>();
  private readonly segmentFailures = new Map<string, number>();

  constructor(
    private readonly database: DatabaseService,
    private readonly osrm: OsrmService,
  ) {}

  /**
   * Ajusta el recorrido a las calles con OSRM (mismo servicio que Historial).
   * Cada tramo ya ajustado se reutiliza. Los que faltan se ajustan esperando como
   * máximo ROAD_WAIT_MS; mientras tanto se dibujan como estimados y el ajuste
   * termina en segundo plano para la siguiente consulta. RoadPrewarmService hace
   * esto cada minuto con el recorrido de hoy, así que normalmente ya está listo.
   */
  private async roadFor(
    vehicleId: number,
    points: TrackPoint[],
    matchRoads: boolean,
  ): Promise<Pick<LiveTrack, 'road' | 'roadPending'>> {
    const segments = segmentsForMatching(points);
    // Vehículo quieto (solo deriva del GPS): no hay recorrido que dibujar
    if (segments.length === 0) return { road: [], roadPending: false };
    // La clave identifica las lecturas exactas del tramo: si llega una más, es otro tramo
    const keys = segments.map((segment) =>
      `${vehicleId}|${segment[0].time}|${segment.at(-1)!.time}|${segment.length}`);

    if (matchRoads) {
      const jobs = segments
        .map((segment, index) => this.matchSegmentOnce(vehicleId, keys[index], segment))
        .filter((job): job is Promise<void> => job !== null);
      if (jobs.length > 0) {
        await Promise.race([Promise.all(jobs), new Promise((resolve) => setTimeout(resolve, ROAD_WAIT_MS))]);
      }
    }

    // Lo que aún no está ajustado: tramo depurado (sin la deriva), marcado como estimado
    const road: RoadParts = segments.flatMap((segment, index) => this.segmentRoads.get(keys[index]) ?? [{
      coordinates: segment.map((pt) => [pt.longitude, pt.latitude] as [number, number]),
      kind: 'estimated' as const,
    }]);
    // Pendiente = queda algún tramo por intentar; uno que OSRM no pudo ajustar se queda estimado
    const roadPending = keys.some((key) => !this.segmentRoads.has(key) && !this.recentlyFailed(key));
    return { road, roadPending };
  }

  /** Ajusta un tramo si no está hecho ni en curso. Devuelve el trabajo en curso, o null. */
  private matchSegmentOnce(vehicleId: number, key: string, segment: TrackPoint[]): Promise<void> | null {
    if (this.segmentRoads.has(key)) {
      // Se marca como usado recientemente para que no lo descarte el límite de tamaño
      const road = this.segmentRoads.get(key)!;
      this.segmentRoads.delete(key);
      this.segmentRoads.set(key, road);
      return null;
    }
    const running = this.segmentJobs.get(key);
    if (running) return running;
    if (this.recentlyFailed(key)) return null;

    const job = this.osrm
      .matchSegments([segment.map((pt) => ({ latitude: pt.latitude, longitude: pt.longitude, gpsDate: new Date(pt.time) }))])
      .then((result) => {
        // OSRM caído devuelve vacío: no se guarda, para reintentar más tarde
        if (result.length === 0) {
          this.segmentFailures.set(key, Date.now());
          return;
        }
        this.segmentFailures.delete(key);
        this.segmentRoads.set(key, result.map((part) => ({ coordinates: part.coordinates, kind: part.kind })));
        if (this.segmentRoads.size > MAX_SEGMENT_ROADS) this.segmentRoads.delete(this.segmentRoads.keys().next().value!);
      })
      .catch((error: unknown) => {
        this.segmentFailures.set(key, Date.now());
        this.logger.warn(`No se pudo ajustar a calles el recorrido ${vehicleId}: ${error instanceof Error ? error.message : error}`);
      })
      .finally(() => this.segmentJobs.delete(key));
    this.segmentJobs.set(key, job);
    return job;
  }

  private recentlyFailed(key: string): boolean {
    const failedAt = this.segmentFailures.get(key);
    if (failedAt === undefined) return false;
    if (Date.now() - failedAt < FAILED_RETRY_MS) return true;
    this.segmentFailures.delete(key);
    return false;
  }

  /**
   * Recorrido de cada celular en el periodo, el de su camión asignado y la
   * comparación entre ambos. Ambos salen de dbo.GPS_Posiciones: el celular como
   * su propio vehículo CEL-xxxx y el camión como lo guarda el recolector GPS.
   */
  async live(
    from: Date,
    to: Date,
    /**
     * Para ver un solo celular comparado con un camión elegido en la web, sin
     * cambiar su asignación. compareVehicleId: número = ese camión; null = solo
     * el celular; undefined = el camión asignado.
     */
    options: {
      deviceId?: string;
      compareVehicleId?: number | null;
      /** false = no esperar el ajuste a calles (lista de celulares). */
      matchRoads?: boolean;
    } = {},
  ): Promise<MobileLiveResult> {
    const pool = await this.database.pool;
    const deviceRequest = pool.request();
    if (options.deviceId) deviceRequest.input('deviceId', sql.VarChar(128), options.deviceId);
    const rows = (await deviceRequest.query<{
      device_id: string; modelo: string | null; ultimo_usuario: string | null; ultimo_contacto_utc: Date;
      id_vehiculo: number | null; placa: string | null;
    }>(`
      SELECT d.device_id, d.modelo, d.ultimo_usuario, d.ultimo_contacto_utc, d.id_vehiculo, v.placa
      FROM dbo.GPS_DispositivosMoviles d
      LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo = d.id_vehiculo
      WHERE d.activo = 1 ${options.deviceId ? 'AND d.device_id = @deviceId' : ''}
      ORDER BY d.ultimo_contacto_utc DESC;
    `)).recordset;
    if (rows.length === 0) return { from: from.toISOString(), to: to.toISOString(), devices: [] };

    // Camión con el que se compara (por defecto, el asignado)
    let comparePlate: string | null = null;
    if (typeof options.compareVehicleId === 'number') {
      const found = (await pool.request()
        .input('vehicleId', sql.Int, options.compareVehicleId)
        .query<{ placa: string }>('SELECT placa FROM dbo.Vehiculos WHERE id_vehiculo = @vehicleId;')).recordset[0];
      if (!found) throw new BadRequestException('El camión a comparar no existe.');
      comparePlate = found.placa.trim();
    }
    const devices = rows.map((row) => ({
      ...row,
      assignedVehicleId: row.id_vehiculo === null ? null : Number(row.id_vehiculo),
      assignedPlate: row.placa?.trim() ?? null,
      ...(options.compareVehicleId === undefined
        ? {}
        : { id_vehiculo: options.compareVehicleId, placa: comparePlate }),
    }));

    // Cantidad y ubicación de las paradas; se piden a la vez que los recorridos
    const stopQueries = Promise.all([
      pool.request()
        .input('from', sql.DateTime2(3), from)
        .input('to', sql.DateTime2(3), to)
        .query<{ device_id: string; tipo_parada: string; total: number }>(`
          SELECT device_id, tipo_parada, COUNT(*) AS total
          FROM dbo.GPS_EventosMovil
          WHERE tipo = 'STOP_END' AND tipo_parada IS NOT NULL
            AND fecha_gps_utc >= @from AND fecha_gps_utc <= @to
          GROUP BY device_id, tipo_parada;
        `),
      pool.request()
        .input('from', sql.DateTime2(3), from)
        .input('to', sql.DateTime2(3), to)
        .query<{
          device_id: string; tipo_parada: string; latitud: number; longitud: number;
          inicio_utc: Date | null; duracion_s: number | null; nombre_lugar: string | null;
        }>(`
          SELECT TOP (1000) device_id, tipo_parada, latitud, longitud, inicio_utc, duracion_s, nombre_lugar
          FROM dbo.GPS_EventosMovil
          WHERE tipo = 'STOP_END' AND tipo_parada IS NOT NULL
            AND fecha_gps_utc >= @from AND fecha_gps_utc <= @to
          ORDER BY fecha_gps_utc;
        `),
    ]);
    stopQueries.catch(() => undefined); // el error se informa al esperarla más abajo

    // Vehículo propio de cada celular (CEL-xxxx)
    const identities = devices.map((d) => phoneVehicleIdentity(d.device_id));
    const phoneRequest = pool.request();
    // El driver ODBC genera parámetros internos @pN. Usa nombres propios.
    const phoneParameters = identities.map((identity, index) => {
      const name = `mobileUnit${index}`;
      phoneRequest.input(name, sql.Int, identity.providerUnitId);
      return `@${name}`;
    });
    const phoneVehicles = new Map<number, number>(); // providerUnitId -> id_vehiculo
    (await phoneRequest.query<{ id_vehiculo: number; id_unidad_proveedor: number }>(`
      SELECT id_vehiculo, id_unidad_proveedor FROM dbo.Vehiculos
      WHERE id_unidad_proveedor IN (${phoneParameters.join(',')});
    `)).recordset.forEach((row) => phoneVehicles.set(Number(row.id_unidad_proveedor), Number(row.id_vehiculo)));

    const vehicleIds = new Set<number>();
    identities.forEach((identity) => {
      const id = phoneVehicles.get(identity.providerUnitId);
      if (id) vehicleIds.add(id);
    });
    devices.forEach((d) => { if (d.id_vehiculo) vehicleIds.add(Number(d.id_vehiculo)); });

    // Posiciones del periodo de todos esos vehículos
    const tracks = new Map<number, TrackPoint[]>();
    if (vehicleIds.size > 0) {
      const posRequest = sqlRequest(pool, 30_000).input('from', sql.DateTime2(3), from).input('to', sql.DateTime2(3), to);
      const ids = [...vehicleIds];
      ids.forEach((id, i) => posRequest.input(`v${i}`, sql.Int, id));
      const rows = (await posRequest.query<{
        id_vehiculo: number; latitud: number; longitud: number; velocidad_kmh: number | null; fecha_gps_utc: Date; adelanto_s: number | null;
      }>(`
        SELECT id_vehiculo, latitud, longitud, velocidad_kmh, fecha_gps_utc,
          DATEDIFF(second, fecha_recepcion_utc, fecha_gps_utc) AS adelanto_s
        FROM dbo.GPS_Posiciones
        WHERE id_vehiculo IN (${ids.map((_, i) => `@v${i}`).join(',')})
          -- Hasta 14 h más: un GPS con el reloj adelantado guarda la lectura en hora futura
          AND fecha_gps_utc >= @from AND fecha_gps_utc <= DATEADD(hour, 14, @to)
        ORDER BY id_vehiculo, fecha_gps_utc;
      `)).recordset;
      for (const row of rows) {
        const time = shiftMinutes(new Date(row.fecha_gps_utc), -clockAheadMinutes(row.adelanto_s)).getTime();
        if (time < from.getTime() || time > to.getTime()) continue;
        const list = tracks.get(Number(row.id_vehiculo)) ?? [];
        list.push({
          latitude: Number(row.latitud),
          longitude: Number(row.longitud),
          time,
          speedKmh: row.velocidad_kmh === null ? null : Number(row.velocidad_kmh),
        });
        tracks.set(Number(row.id_vehiculo), list);
      }
    }

    const [stopCounts, stopPlaces] = await stopQueries;
    const stops = new Map<string, Record<string, number>>();
    stopCounts.recordset.forEach((row) => {
      const byType = stops.get(row.device_id) ?? {};
      byType[row.tipo_parada] = Number(row.total);
      stops.set(row.device_id, byType);
    });

    const stopLists = new Map<string, LiveStop[]>();
    stopPlaces.recordset.forEach((row) => {
      const list = stopLists.get(row.device_id) ?? [];
      list.push({
        latitude: Number(row.latitud),
        longitude: Number(row.longitud),
        type: row.tipo_parada,
        start: row.inicio_utc ? new Date(row.inicio_utc).toISOString() : null,
        durationSeconds: row.duracion_s === null ? null : Number(row.duracion_s),
        place: row.nombre_lugar,
      });
      stopLists.set(row.device_id, list);
    });

    const toLive = async (vehicleId: number | undefined, plate: string): Promise<LiveTrack | null> => {
      if (!vehicleId) return null;
      const points = tracks.get(vehicleId) ?? [];
      const last = points.at(-1);
      return {
        vehicleId,
        plate,
        last: last
          ? { latitude: last.latitude, longitude: last.longitude, time: new Date(last.time).toISOString(), speedKmh: last.speedKmh }
          : null,
        // Solo lecturas con avance real (sin la deriva del GPS de un vehículo quieto)
        trail: downsample(segmentsForMatching(points).flat(), 1500)
          .map((pt) => [pt.longitude, pt.latitude, pt.time] as LiveTrackPoint),
        ...await this.roadFor(vehicleId, points, options.matchRoads ?? true),
      };
    };

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      devices: await Promise.all(devices.map(async (d, i) => {
        const phoneVehicleId = phoneVehicles.get(identities[i].providerUnitId);
        const phonePoints = phoneVehicleId ? tracks.get(phoneVehicleId) ?? [] : [];
        const truckPoints = d.id_vehiculo ? tracks.get(Number(d.id_vehiculo)) ?? [] : [];
        const [phone, truck] = await Promise.all([
          toLive(phoneVehicleId, identities[i].plate),
          d.id_vehiculo ? toLive(Number(d.id_vehiculo), d.placa?.trim() ?? '') : Promise.resolve(null),
        ]);
        return {
          deviceId: d.device_id,
          model: d.modelo,
          lastUser: d.ultimo_usuario,
          lastSeenAt: new Date(d.ultimo_contacto_utc).toISOString(),
          assignedVehicleId: d.assignedVehicleId,
          assignedPlate: d.assignedPlate,
          phone,
          truck,
          comparison: d.id_vehiculo
            ? { ...compareTracks(phonePoints, truckPoints), travelTogetherPct: travelTogetherPct(phonePoints, truckPoints) }
            : null,
          // Un celular que no salió del lugar no recorrió nada, aunque su señal salte
          phoneKm: leftPlace(phonePoints) ? trackKm(phonePoints) : 0,
          stops: stops.get(d.device_id) ?? {},
          stopList: stopLists.get(d.device_id) ?? [],
        };
      })),
    };
  }
}
