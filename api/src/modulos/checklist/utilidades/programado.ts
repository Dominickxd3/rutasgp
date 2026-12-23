import { Logger } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import type { DatabaseService } from '../../../baseDatos/database.service';

/** A quién puso Distribución en el camión ese día, comparado con quien hizo el checklist. */
export interface Programado { chofer: string; coincide: boolean; esAuxiliar: boolean }
export interface FilaProgramada { placa: string; fecha: string; chofer: string; auxiliar: string | null }

const logger = new Logger('ChoferProgramado');
const sinGuion = (placa: string) => placa.replace(/[^A-Z0-9]/gi, '').toUpperCase();
const normal = (nombre: string) => nombre.normalize('NFD').replace(/\p{M}+/gu, '').toUpperCase().trim().replace(/\s+/g, ' ');

/** null = Distribución no programó a nadie para ese camión y día. */
export function comparar(filas: FilaProgramada[], placa: string, fecha: string, persona: string): Programado | null {
  // Con varios viajes en el día vale cualquiera de sus choferes
  const viajes = filas.filter((f) => f.fecha === fecha && sinGuion(f.placa) === sinGuion(placa) && f.chofer.trim());
  if (!viajes.length) return null;
  const choferes = new Map(viajes.map((f) => [normal(f.chofer), f.chofer.trim()]));
  return {
    chofer: [...choferes.values()].join(' / '), coincide: choferes.has(normal(persona)),
    esAuxiliar: viajes.some((f) => !!f.auxiliar && normal(f.auxiliar) === normal(persona)),
  };
}

/** Salidas vigentes de esas jornadas, confirmadas o no. Es un dato de apoyo: si falla, el checklist se muestra igual. */
export async function buscarProgramados(database: DatabaseService, fechas: string[]): Promise<FilaProgramada[]> {
  if (!fechas.length) return [];
  const orden = [...fechas].sort();
  try {
    const { recordset } = await (await database.pool).request()
      .input('desde', sql.VarChar(10), orden[0]).input('hasta', sql.VarChar(10), orden.at(-1))
      .query<FilaProgramada>(`
        IF OBJECT_ID(N'dbo.Distribucion_SalidaProgramada', N'U') IS NOT NULL
          SELECT v.placa, CONVERT(char(10), o.fecha_despacho, 23) AS fecha, s.chofer, s.auxiliar
          FROM dbo.Distribucion_SalidaProgramada s
          JOIN dbo.Distribucion_OrdenDespacho o ON o.id_orden = s.id_orden
          JOIN dbo.Vehiculos v ON v.id_vehiculo = s.id_vehiculo
          WHERE s.vigente = 1 AND o.fecha_despacho BETWEEN CONVERT(date, @desde, 23) AND CONVERT(date, @hasta, 23);`);
    return recordset ?? [];
  } catch (error) {
    logger.warn(`No se pudo leer el chofer programado: ${error instanceof Error ? error.message : error}`);
    return [];
  }
}
