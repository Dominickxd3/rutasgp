import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

import { DatabaseService } from '../../../baseDatos/database.service';
import type { Conformidad } from '../utilidades/conformidad';
import { carpetaDelDia, fotosDelPdf, nombre, nombrePdf, pdfInspeccion, rutaFoto, type Registro } from '../utilidades/carpeta';
import { buscarProgramados, comparar } from '../utilidades/programado';

export interface InspeccionPendiente { deviceId: string; id: string; fecha: string; placa: string; json: string }
export interface FotoPendiente { deviceId: string; id: string; foto: string; control: number }

const CADA_MS = 60_000;
const REINTENTO_MS = 60 * 60_000;
const COLUMNAS = `device_id AS deviceId, CONVERT(char(36), inspeccion_id) AS id,
  CONVERT(char(10), fecha_operativa, 23) AS fecha, placa, datos_json AS json`;

/**
 * Copia cada checklist a la carpeta compartida: PDF y fotos por placa, mes y día.
 * Si la red no responde, todo queda pendiente en la base y se reintenta cada minuto.
 */
@Injectable()
export class CarpetaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CarpetaService.name);
  private timer: NodeJS.Timeout | null = null;
  private trabajando = false;
  private ultimoAviso = '';
  /** Elementos con un problema propio: esperan una hora para no frenar a los demás. */
  private readonly espera = new Map<string, number>();

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    // Igual que la recolección GPS: solo en la copia principal del balanceador.
    if (!this.raiz || !this.config.get<boolean>('collection.enabled', true)) return;
    this.timer = setInterval(() => void this.copiarPendientes(), CADA_MS);
    this.timer.unref();
    void this.copiarPendientes();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private get raiz(): string {
    const raiz = this.config.get<string>('checklist.carpetaDir', '');
    return raiz && isAbsolute(raiz) ? raiz : '';
  }

  async copiarPendientes(): Promise<number> {
    if (this.trabajando || !this.raiz) return 0;
    this.trabajando = true;
    let copiados = 0;
    try {
      const inspecciones = await this.inspeccionesPendientes();
      const fotos = await this.fotosPendientes();
      if (inspecciones.length + fotos.length === 0) return 0;
      // La carpeta principal no se crea aquí: si falta, es que la red o el permiso fallan.
      await stat(this.raiz);
      for (const i of inspecciones) {
        copiados += await this.intentar(i.id, async () => {
          const firmado = await this.escribirPdf(i);
          await this.marcarInspeccion(i);
          // Si el supervisor firmó mientras se escribía, el PDF se rehace ahora para no perder su conformidad.
          if (!firmado && await this.conformidad(i)) await this.escribirPdf(i);
        });
      }
      const registros = new Map<string, InspeccionPendiente | null>();
      const copiadas = new Map<InspeccionPendiente, FotoPendiente[]>();
      for (const f of fotos) {
        copiados += await this.intentar(f.foto, async () => {
          const clave = `${f.deviceId}|${f.id}`;
          if (!registros.has(clave)) registros.set(clave, await this.buscarInspeccion(f.deviceId, f.id));
          const i = registros.get(clave);
          if (!i) throw new Error('no se encontró su inspección');
          const registro = JSON.parse(i.json) as Registro;
          const origen = this.fotoLocal(i, f.foto);
          const destino = join(carpetaDelDia(this.raiz, i.placa, i.fecha), rutaFoto(registro, f.control, f.foto));
          await stat(origen);
          await this.escribir(destino, (temporal) => copyFile(origen, temporal));
          copiadas.set(i, [...(copiadas.get(i) ?? []), f]);
        });
      }
      // Las fotos llegan después del PDF: se rehace una vez por tanda y recién entonces se dan por copiadas.
      for (const [i, suyas] of copiadas) {
        await this.intentar(`pdf ${i.id}`, async () => {
          await this.escribirPdf(i);
          for (const f of suyas) await this.marcarFoto(f);
        });
      }
      this.ultimoAviso = '';
      if (copiados > 0) this.logger.log(`${copiados} archivos copiados a la carpeta compartida`);
    } catch (error) {
      const mensaje = `Carpeta compartida pendiente: ${error instanceof Error ? error.message : 'error desconocido'}`;
      if (mensaje !== this.ultimoAviso) this.logger.warn(mensaje);
      this.ultimoAviso = mensaje;
    } finally {
      this.trabajando = false;
    }
    return copiados;
  }

  private fotoLocal(i: InspeccionPendiente, foto: string): string {
    return join(this.config.get<string>('checklist.photosDir', ''), i.fecha, i.id.toLowerCase(), `${foto.toLowerCase()}.jpg`);
  }

  /** Devuelve true si el PDF ya lleva la conformidad del supervisor. */
  private async escribirPdf(i: InspeccionPendiente): Promise<boolean> {
    const registro = JSON.parse(i.json) as Registro;
    const fotos = new Map<string, Buffer>();
    for (const id of fotosDelPdf(registro)) {
      const datos = await readFile(this.fotoLocal(i, id)).catch(() => null);
      if (datos) fotos.set(id, datos);
    }
    const conformidad = await this.conformidad(i);
    const programado = comparar(await buscarProgramados(this.database, [i.fecha]), i.placa, i.fecha, nombre(registro));
    await this.escribir(join(carpetaDelDia(this.raiz, i.placa, i.fecha), nombrePdf(registro)),
      (temporal) => writeFile(temporal, pdfInspeccion(registro, fotos, conformidad, programado)));
    return conformidad !== null;
  }

  private async intentar(id: string, tarea: () => Promise<void>): Promise<number> {
    if ((this.espera.get(id) ?? 0) > Date.now()) return 0;
    try {
      await tarea();
      this.espera.delete(id);
      return 1;
    } catch (error) {
      await stat(this.raiz); // Si se perdió la red, corta aquí y reintenta todo en un minuto.
      this.espera.set(id, Date.now() + REINTENTO_MS);
      this.logger.error(`No se pudo copiar ${id}: ${error instanceof Error ? error.message : 'error desconocido'}`);
      return 0;
    }
  }

  /** Nadie ve un archivo a medias: se escribe con otro nombre y luego se renombra. */
  private async escribir(destino: string, crear: (temporal: string) => Promise<void>): Promise<void> {
    await mkdir(dirname(destino), { recursive: true });
    const temporal = join(dirname(destino), `${randomUUID()}.tmp`);
    try {
      await crear(temporal);
      await rename(temporal, destino);
    } catch (error) {
      await rm(temporal, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  protected async inspeccionesPendientes(): Promise<InspeccionPendiente[]> {
    const result = await (await this.database.pool).request().query<InspeccionPendiente>(`
      SELECT TOP (50) ${COLUMNAS} FROM dbo.GPS_ChecklistInspecciones
      WHERE en_carpeta_utc IS NULL ORDER BY recibida_utc;`);
    return result.recordset;
  }

  protected async fotosPendientes(): Promise<FotoPendiente[]> {
    const result = await (await this.database.pool).request().query<FotoPendiente>(`
      SELECT TOP (500) device_id AS deviceId, CONVERT(char(36), inspeccion_id) AS id,
        CONVERT(char(36), foto_id) AS foto, control
      FROM dbo.GPS_ChecklistFotos
      WHERE recibida_utc IS NOT NULL AND en_carpeta_utc IS NULL ORDER BY recibida_utc;`);
    return result.recordset;
  }

  protected async buscarInspeccion(deviceId: string, id: string): Promise<InspeccionPendiente | null> {
    const result = await (await this.database.pool).request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('id', sql.UniqueIdentifier, id)
      .query<InspeccionPendiente>(`
        SELECT ${COLUMNAS} FROM dbo.GPS_ChecklistInspecciones
        WHERE device_id = @deviceId AND inspeccion_id = @id;`);
    return result.recordset[0] ?? null;
  }

  protected async conformidad(i: InspeccionPendiente): Promise<Conformidad | null> {
    try {
      const result = await (await this.database.pool).request()
        .input('deviceId', sql.VarChar(128), i.deviceId)
        .input('id', sql.UniqueIdentifier, i.id)
        .query<{ usuario: string; nombre: string; observacion: string; firma: string; firmada: Date }>(`
          SELECT supervisor_usuario AS usuario, supervisor_nombre AS nombre, observacion,
            firma_json AS firma, firmada_utc AS firmada
          FROM dbo.GPS_ChecklistConformidades WHERE device_id = @deviceId AND inspeccion_id = @id;`);
      const fila = result.recordset[0];
      return fila ? { ...fila, firma: JSON.parse(fila.firma) as number[][][], firmada: fila.firmada.getTime() } : null;
    } catch (error) {
      // 208: aún no se ejecutó el script 034. El PDF se guarda igual, sin conformidad.
      if ((error as { number?: number }).number === 208 || /GPS_ChecklistConformidades/.test(String(error))) return null;
      throw error;
    }
  }

  protected async marcarInspeccion(i: InspeccionPendiente): Promise<void> {
    await (await this.database.pool).request()
      .input('deviceId', sql.VarChar(128), i.deviceId)
      .input('id', sql.UniqueIdentifier, i.id)
      .query(`
        UPDATE dbo.GPS_ChecklistInspecciones SET en_carpeta_utc = sysutcdatetime()
        WHERE device_id = @deviceId AND inspeccion_id = @id;`);
  }

  protected async marcarFoto(f: FotoPendiente): Promise<void> {
    await (await this.database.pool).request()
      .input('deviceId', sql.VarChar(128), f.deviceId)
      .input('id', sql.UniqueIdentifier, f.id)
      .input('foto', sql.UniqueIdentifier, f.foto)
      .query(`
        UPDATE dbo.GPS_ChecklistFotos SET en_carpeta_utc = sysutcdatetime()
        WHERE device_id = @deviceId AND inspeccion_id = @id AND foto_id = @foto;`);
  }
}
