import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { DatabaseService } from '../../../baseDatos/database.service';
import { fotosDelPdf, nombre, nombrePdf, pdfInspeccion, type Registro } from '../utilidades/carpeta';
import type { Conformidad } from '../utilidades/conformidad';
import { leerPlaca, leerRango, leerRegistro } from '../utilidades/consulta';
import { leerUuid } from '../utilidades/inspeccion';
import { buscarProgramados, comparar } from '../utilidades/programado';

const MAXIMO = 500;

export interface ResumenInspeccion {
  id: string; date: string; plate: string; inspector: string; completedAt: Date; receivedAt: Date;
  findings: number; risks: number; photos: number; photosReceived: number; supervisor: string | null;
}
export interface InspeccionRecibida { id: string; date: string; plate: string; inspector: string; findings: number; risks: number; receivedAt: Date }
export interface InspeccionGuardada {
  date: string; plate: string; receivedAt: Date; json: string; received: string[];
  supervisor: string | null; note: string | null; signedAt: Date | null;
  supervisorUser: string | null; signature: string | null;
}

/** La firma del supervisor vive en su propia tabla (script 034), que puede no existir todavía. */
const conConformidad = (consulta: (columnas: string, union: string) => string, columnas: string, vacias: string) => `
  IF OBJECT_ID(N'dbo.GPS_ChecklistConformidades', N'U') IS NOT NULL
    ${consulta(columnas, `LEFT JOIN dbo.GPS_ChecklistConformidades c
      ON c.device_id = i.device_id AND c.inspeccion_id = i.inspeccion_id`)}
  ELSE
    ${consulta(vacias, '')}`;

const conformidadDe = (g: InspeccionGuardada): Conformidad | null => (g.signedAt ? {
  usuario: g.supervisorUser ?? '', nombre: g.supervisor ?? '', observacion: g.note ?? '',
  firma: JSON.parse(g.signature ?? '[]') as number[][][], firmada: g.signedAt.getTime(),
} : null);

/** Checklists recibidos, solo para leerlos desde la web. */
@Injectable()
export class ConsultaService {
  constructor(private readonly database: DatabaseService, private readonly config: ConfigService) {}

  async listar(from: unknown, to: unknown, plate?: unknown) {
    const { desde, hasta } = leerRango(from, to);
    const placa = plate === undefined ? null : leerPlaca(plate);
    const [inspecciones, vehicles] = await Promise.all([this.buscarLista(desde, hasta, placa), this.camiones()]);
    const salidas = await buscarProgramados(this.database, inspecciones.map((i) => i.date));
    return {
      inspections: inspecciones.slice(0, MAXIMO).map((i) => ({
        ...i, id: i.id.toLowerCase(), scheduled: comparar(salidas, i.plate, i.date, i.inspector),
      })),
      truncated: inspecciones.length > MAXIMO,
      vehicles,
    };
  }

  async detalle(id: unknown) {
    const { uuid, guardada } = await this.exigir(id);
    const registro = JSON.parse(guardada.json) as Registro;
    return {
      id: uuid, date: guardada.date, plate: guardada.plate, receivedAt: guardada.receivedAt,
      ...leerRegistro(registro, guardada.received), scheduled: await this.programado(guardada, registro),
      conformity: guardada.signedAt ? { supervisor: guardada.supervisor, note: guardada.note, signedAt: guardada.signedAt, signature: conformidadDe(guardada)!.firma } : null,
    };
  }

  async pdf(id: unknown): Promise<{ name: string; content: Buffer }> {
    const { uuid, guardada } = await this.exigir(id);
    const registro = JSON.parse(guardada.json) as Registro;
    const raiz = this.config.get<string>('checklist.photosDir', '');
    const recibidas = new Set(guardada.received.map((foto) => foto.toLowerCase()));
    const fotos = new Map<string, Buffer>();
    // Una foto que aún no llegó no impide descargar el resto del reporte
    for (const foto of raiz && isAbsolute(raiz) ? fotosDelPdf(registro) : []) {
      const datos = recibidas.has(foto) ? await readFile(join(raiz, guardada.date, uuid, `${foto}.jpg`)).catch(() => null) : null;
      if (datos) fotos.set(foto, datos);
    }
    return { name: `${guardada.plate} ${guardada.date} ${nombrePdf(registro)}`, content: pdfInspeccion(registro, fotos, conformidadDe(guardada), await this.programado(guardada, registro)) };
  }

  async foto(id: unknown, foto: unknown): Promise<Buffer> {
    const fotoId = leerUuid(foto, 'Fotografía');
    const { uuid, guardada } = await this.exigir(id);
    const raiz = this.config.get<string>('checklist.photosDir', '');
    if (!raiz || !isAbsolute(raiz)) throw new ServiceUnavailableException('El servidor aún no puede mostrar fotografías.');
    // La ruta sale de identificadores validados y registrados, nunca de texto libre
    if (!guardada.received.some((recibida) => recibida.toLowerCase() === fotoId)) {
      throw new NotFoundException('La fotografía aún no llega al servidor.');
    }
    return readFile(join(raiz, guardada.date, uuid, `${fotoId}.jpg`))
      .catch(() => { throw new NotFoundException('No se encontró la fotografía.'); });
  }

  /** Las que llegaron al servidor entre dos instantes, para avisar de ellas. */
  async recibidas(desde: Date, hasta: Date): Promise<InspeccionRecibida[]> {
    const result = await (await this.database.pool).request()
      .input('desde', sql.DateTime2(3), desde)
      .input('hasta', sql.DateTime2(3), hasta)
      .query<InspeccionRecibida>(`
        SELECT LOWER(CONVERT(char(36), inspeccion_id)) AS id, CONVERT(char(10), fecha_operativa, 23) AS date, placa AS plate,
          inspector_nombre AS inspector, hallazgos AS findings, riesgos AS risks, recibida_utc AS receivedAt
        FROM dbo.GPS_ChecklistInspecciones
        WHERE recibida_utc >= @desde AND recibida_utc <= @hasta;`);
    return result.recordset;
  }

  private async programado(g: InspeccionGuardada, registro: Registro) {
    return comparar(await buscarProgramados(this.database, [g.date]), g.plate, g.date, nombre(registro));
  }

  private async exigir(id: unknown): Promise<{ uuid: string; guardada: InspeccionGuardada }> {
    const uuid = leerUuid(id, 'Inspección');
    const guardada = await this.buscar(uuid);
    if (!guardada) throw new NotFoundException('Ese checklist no existe.');
    return { uuid, guardada };
  }

  protected async buscarLista(desde: string, hasta: string, placa: string | null): Promise<ResumenInspeccion[]> {
    const result = await (await this.database.pool).request()
      .input('desde', sql.VarChar(10), desde)
      .input('hasta', sql.VarChar(10), hasta)
      .input('placa', sql.VarChar(15), placa)
      .query<ResumenInspeccion>(conConformidad((columnas, union) => `
        SELECT TOP (${MAXIMO + 1}) CONVERT(char(36), i.inspeccion_id) AS id, CONVERT(char(10), i.fecha_operativa, 23) AS date,
          i.placa AS plate, i.inspector_nombre AS inspector, i.cerrada_utc AS completedAt, i.recibida_utc AS receivedAt,
          i.hallazgos AS findings, i.riesgos AS risks, f.total AS photos, f.recibidas AS photosReceived, ${columnas}
        FROM dbo.GPS_ChecklistInspecciones i
        CROSS APPLY (SELECT COUNT(*) AS total, COUNT(recibida_utc) AS recibidas FROM dbo.GPS_ChecklistFotos
          WHERE device_id = i.device_id AND inspeccion_id = i.inspeccion_id) f
        ${union}
        WHERE i.fecha_operativa BETWEEN CONVERT(date, @desde, 23) AND CONVERT(date, @hasta, 23)
          AND (@placa IS NULL OR REPLACE(i.placa, '-', '') = REPLACE(@placa, '-', ''))
        ORDER BY i.fecha_operativa DESC, i.cerrada_utc DESC;`,
      'c.supervisor_nombre AS supervisor', 'CAST(NULL AS nvarchar(200)) AS supervisor'));
    return result.recordset;
  }

  /**
   * Camiones activos que registró el proveedor GPS. Desde 800 000 000 los identificadores los genera el
   * aplicativo: son celulares (CEL-) o vehículos creados en pruebas, y no cuentan en la flota.
   */
  protected async camiones(): Promise<string[]> {
    const result = await (await this.database.pool).request().query<{ plate: string }>(`
      SELECT placa AS plate FROM dbo.Vehiculos WHERE activo = 1 AND placa NOT LIKE 'CEL-%' AND id_unidad_proveedor < 800000000 ORDER BY placa;`);
    return result.recordset.map((fila) => fila.plate.trim());
  }

  protected async buscar(id: string): Promise<InspeccionGuardada | null> {
    const pool = await this.database.pool;
    const result = await pool.request().input('id', sql.UniqueIdentifier, id)
      .query<Omit<InspeccionGuardada, 'received'> & { deviceId: string }>(conConformidad((columnas, union) => `
        SELECT TOP (1) i.device_id AS deviceId, CONVERT(char(10), i.fecha_operativa, 23) AS date, i.placa AS plate,
          i.recibida_utc AS receivedAt, i.datos_json AS json, ${columnas}
        FROM dbo.GPS_ChecklistInspecciones i ${union}
        WHERE i.inspeccion_id = @id;`,
      'c.supervisor_nombre AS supervisor, c.observacion AS note, c.firmada_utc AS signedAt, c.supervisor_usuario AS supervisorUser, c.firma_json AS signature',
      'CAST(NULL AS nvarchar(200)) AS supervisor, CAST(NULL AS nvarchar(500)) AS note, CAST(NULL AS datetime2(3)) AS signedAt, CAST(NULL AS nvarchar(150)) AS supervisorUser, CAST(NULL AS nvarchar(max)) AS signature'));
    const fila = result.recordset[0];
    if (!fila) return null;
    const fotos = await pool.request()
      .input('id', sql.UniqueIdentifier, id).input('deviceId', sql.VarChar(128), fila.deviceId)
      .query<{ foto: string }>(`
        SELECT CONVERT(char(36), foto_id) AS foto FROM dbo.GPS_ChecklistFotos
        WHERE device_id = @deviceId AND inspeccion_id = @id AND recibida_utc IS NOT NULL;`);
    return { ...fila, received: fotos.recordset.map((f) => f.foto) };
  }
}
