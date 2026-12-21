import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../baseDatos/database.service';
import type { TripsIntegrityReport } from '../tipos/trip.types';

/** Control de integridad entre eventos, recorridos y paradas. Solo lee. */
@Injectable()
export class TripAuditService {
  constructor(
    private readonly database: DatabaseService,
  ) {}

  /**
   * Audita la integridad entre eventos, recorridos y paradas.
   * No corrige datos: sirve como tablero de control antes de usar el dataset.
   */
  async getIntegrityReport(): Promise<TripsIntegrityReport> {
    const pool = await this.database.pool;

    const totalsResult = await pool.request().query<Record<string, number>>(`
      SELECT
        (SELECT COUNT(*) FROM dbo.GPS_Posiciones) AS posiciones,
        (SELECT COUNT(*) FROM dbo.GPS_GeocercaEventos WHERE estado <> 'DESCARTADO') AS eventosVigentes,
        (SELECT COUNT(*) FROM dbo.GPS_Recorridos) AS recorridos,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas) AS paradas
    `);

    const checksResult = await pool.request().query<Record<string, number>>(`
      SELECT
        (SELECT COUNT(*) FROM dbo.GPS_Paradas WHERE id_recorrido IS NULL) AS paradasSinRecorrido,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas p
           JOIN dbo.GPS_Recorridos r ON r.id_recorrido = p.id_recorrido
          WHERE p.fecha_inicio_utc < r.fecha_inicio_utc
             OR (r.fecha_fin_utc IS NOT NULL AND p.fecha_fin_utc > r.fecha_fin_utc)) AS paradasFueraDeIntervalo,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas p
           JOIN dbo.GPS_Recorridos r ON r.id_recorrido = p.id_recorrido
          WHERE p.id_vehiculo <> r.id_vehiculo) AS paradasVehiculoInconsistente,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas
          WHERE id_posicion_inicio IS NULL OR id_posicion_fin IS NULL) AS paradasSinTrazabilidad,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas
          WHERE version_algoritmo IS NULL OR LTRIM(RTRIM(version_algoritmo)) = '') AS paradasSinVersion,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas
          WHERE tipo_ubicacion = 'SEDE' AND id_sede IS NULL) AS paradasSedeSinIdSede,
        (SELECT COUNT(*) FROM dbo.GPS_Paradas
          WHERE fecha_fin_utc < fecha_inicio_utc) AS paradasIntervaloInvalido,
        (SELECT COUNT(*) FROM (
           SELECT p.id_vehiculo, p.fecha_inicio_utc
           FROM dbo.GPS_Paradas p
           GROUP BY p.id_vehiculo, p.fecha_inicio_utc
           HAVING COUNT(*) > 1
         ) duplicadas) AS paradasDuplicadas,
        (SELECT COUNT(*) FROM (
           SELECT r.id_recorrido
           FROM dbo.GPS_Recorridos r
           LEFT JOIN dbo.GPS_Paradas p ON p.id_recorrido = r.id_recorrido
           GROUP BY r.id_recorrido, r.cantidad_paradas
           HAVING r.cantidad_paradas <> COUNT(p.id_parada)
         ) conteo) AS recorridosConConteoInconsistente,
        (SELECT COUNT(*) FROM (
           SELECT r.id_recorrido
           FROM dbo.GPS_Recorridos r
           LEFT JOIN dbo.GPS_Paradas p ON p.id_recorrido = r.id_recorrido
           GROUP BY r.id_recorrido, r.duracion_paradas_seg
           HAVING r.duracion_paradas_seg <> ISNULL(SUM(p.duracion_segundos), 0)
         ) duracion) AS recorridosConDuracionInconsistente,
        (SELECT COUNT(*) FROM dbo.GPS_Recorridos WHERE id_evento_salida IS NULL) AS recorridosSinEventoSalida,
        (SELECT COUNT(*) FROM dbo.GPS_Recorridos r
           JOIN dbo.GPS_GeocercaEventos e ON e.id_evento = r.id_evento_salida
          WHERE e.estado = 'DESCARTADO') AS recorridosConOrigenDescartado,
        (SELECT COUNT(*) FROM dbo.GPS_Recorridos
          WHERE version_algoritmo IS NULL OR LTRIM(RTRIM(version_algoritmo)) = '') AS recorridosSinVersion,
        (SELECT COUNT(*) FROM dbo.GPS_Recorridos r
          WHERE NOT EXISTS (
            SELECT 1 FROM dbo.GPS_Paradas p WHERE p.id_recorrido = r.id_recorrido
          )) AS recorridosSinParadas,
        (SELECT COUNT(*) FROM dbo.GPS_GeocercaEventos e
          WHERE e.tipo_evento = 'SALIDA' AND e.estado <> 'DESCARTADO'
            AND NOT EXISTS (
              SELECT 1 FROM dbo.GPS_GeocercaEventos x
              WHERE x.id_vehiculo = e.id_vehiculo
                AND x.tipo_evento = 'ENTRADA' AND x.estado <> 'DESCARTADO'
                AND x.fecha_gps_utc > e.fecha_gps_utc
                AND NOT EXISTS (
                  SELECT 1 FROM dbo.GPS_GeocercaEventos y
                  WHERE y.id_vehiculo = e.id_vehiculo
                    AND y.tipo_evento = 'SALIDA' AND y.estado <> 'DESCARTADO'
                    AND y.fecha_gps_utc > e.fecha_gps_utc
                    AND y.fecha_gps_utc < x.fecha_gps_utc
                )
            )) AS salidasSinRetorno,
        (SELECT COUNT(*) FROM dbo.GPS_GeocercaEventos e
          WHERE e.tipo_evento = 'ENTRADA' AND e.estado <> 'DESCARTADO'
            AND NOT EXISTS (
              SELECT 1 FROM dbo.GPS_GeocercaEventos x
              WHERE x.id_vehiculo = e.id_vehiculo
                AND x.tipo_evento = 'SALIDA' AND x.estado <> 'DESCARTADO'
                AND x.fecha_gps_utc < e.fecha_gps_utc
                AND NOT EXISTS (
                  SELECT 1 FROM dbo.GPS_GeocercaEventos y
                  WHERE y.id_vehiculo = e.id_vehiculo
                    AND y.tipo_evento = 'ENTRADA' AND y.estado <> 'DESCARTADO'
                    AND y.fecha_gps_utc > x.fecha_gps_utc
                    AND y.fecha_gps_utc < e.fecha_gps_utc
                )
            )) AS entradasSinSalida
    `);

    const distributionResult = await pool.request().query<{
      tipo: string;
      valor: string;
      cantidad: number;
    }>(`
      SELECT 'estado' AS tipo, estado AS valor, COUNT(*) AS cantidad
      FROM dbo.GPS_Recorridos GROUP BY estado
      UNION ALL
      SELECT 'confianza', nivel_confianza, COUNT(*)
      FROM dbo.GPS_Paradas GROUP BY nivel_confianza
      UNION ALL
      SELECT 'ubicacion', tipo_ubicacion, COUNT(*)
      FROM dbo.GPS_Paradas GROUP BY tipo_ubicacion
      UNION ALL
      SELECT 'version', ISNULL(version_algoritmo, '(sin versión)'), COUNT(*)
      FROM dbo.GPS_Recorridos GROUP BY version_algoritmo;
    `);

    const controls = checksResult.recordset[0] ?? {};
    const resumen = (totalsResult.recordset[0] ?? {
      posiciones: 0,
      eventosVigentes: 0,
      recorridos: 0,
      paradas: 0,
    }) as TripsIntegrityReport['resumen'];

    const incidencias: TripsIntegrityReport['incidencias'] = [];
    const addIncidence = (
      codigo: string,
      severidad: 'ERROR' | 'ADVERTENCIA' | 'INFO',
      descripcion: string,
      cantidad: number,
    ) => {
      if (cantidad > 0) incidencias.push({ codigo, severidad, descripcion, cantidad });
    };

    addIncidence(
      'PARADAS_SIN_RECORRIDO',
      'ERROR',
      'Paradas sin id_recorrido: no se pueden atribuir a un viaje.',
      controls.paradasSinRecorrido,
    );
    addIncidence(
      'PARADAS_FUERA_DE_INTERVALO',
      'ERROR',
      'Paradas cuya fecha no cae dentro del intervalo de su recorrido.',
      controls.paradasFueraDeIntervalo,
    );
    addIncidence(
      'PARADAS_VEHICULO_INCONSISTENTE',
      'ERROR',
      'Paradas cuyo vehículo no coincide con el del recorrido.',
      controls.paradasVehiculoInconsistente,
    );
    addIncidence(
      'PARADAS_DUPLICADAS',
      'ERROR',
      'Más de una parada del mismo vehículo con el mismo inicio.',
      controls.paradasDuplicadas,
    );
    addIncidence(
      'PARADAS_INTERVALO_INVALIDO',
      'ERROR',
      'Paradas con fecha de fin anterior a la fecha de inicio.',
      controls.paradasIntervaloInvalido,
    );
    addIncidence(
      'RECORRIDO_CON_CONTEO_INCONSISTENTE',
      'ADVERTENCIA',
      'cantidad_paradas difiere de las paradas realmente asociadas.',
      controls.recorridosConConteoInconsistente,
    );
    addIncidence(
      'RECORRIDO_CON_DURACION_INCONSISTENTE',
      'ADVERTENCIA',
      'duracion_paradas_seg difiere de la suma de sus paradas.',
      controls.recorridosConDuracionInconsistente,
    );
    addIncidence(
      'PARADAS_SIN_TRAZABILIDAD',
      'ADVERTENCIA',
      'Paradas sin id_posicion_inicio o id_posicion_fin.',
      controls.paradasSinTrazabilidad,
    );
    addIncidence(
      'PARADAS_SIN_VERSION',
      'ADVERTENCIA',
      'Paradas sin versión de algoritmo; no son comparables entre sí.',
      controls.paradasSinVersion,
    );
    addIncidence(
      'RECORRIDOS_SIN_VERSION',
      'ADVERTENCIA',
      'Recorridos sin versión de algoritmo.',
      controls.recorridosSinVersion,
    );
    addIncidence(
      'PARADAS_SEDE_SIN_ID',
      'ADVERTENCIA',
      'Paradas clasificadas como SEDE pero sin id_sede.',
      controls.paradasSedeSinIdSede,
    );
    addIncidence(
      'RECORRIDO_SIN_EVENTO_SALIDA',
      'ADVERTENCIA',
      'Recorridos sin evento de salida asociado.',
      controls.recorridosSinEventoSalida,
    );
    addIncidence(
      'RECORRIDO_ORIGEN_DESCARTADO',
      'ADVERTENCIA',
      'Recorridos cuyo evento de salida fue descartado.',
      controls.recorridosConOrigenDescartado,
    );
    addIncidence(
      'SALIDAS_SIN_RETORNO',
      'INFO',
      'Salidas observadas sin ENTRADA posterior; el viaje queda abierto o incompleto.',
      controls.salidasSinRetorno,
    );
    addIncidence(
      'ENTRADAS_SIN_SALIDA',
      'INFO',
      'Entradas observadas sin SALIDA previa; no se inventa el origen.',
      controls.entradasSinSalida,
    );
    addIncidence(
      'RECORRIDOS_SIN_PARADAS',
      'INFO',
      'Recorridos sin paradas detectadas (puede ser normal en viajes cortos).',
      controls.recorridosSinParadas,
    );

    const estado = incidencias.some((i) => i.severidad === 'ERROR')
      ? 'ERROR'
      : incidencias.some((i) => i.severidad === 'ADVERTENCIA')
        ? 'ADVERTENCIA'
        : 'OK';

    const distribution = (tipo: string) =>
      distributionResult.recordset
        .filter((row) => row.tipo === tipo)
        .map((row) => ({ valor: row.valor, cantidad: row.cantidad }));

    return {
      generadoEnUtc: new Date().toISOString(),
      estado,
      resumen,
      controles: controls,
      distribucion: {
        estados: distribution('estado'),
        confianza: distribution('confianza'),
        ubicacion: distribution('ubicacion'),
        versiones: distribution('version'),
      },
      incidencias,
    };
  }
}
