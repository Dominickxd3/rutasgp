import {
  BadRequestException, ConflictException, Injectable, Logger, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { DatabaseService } from '../../../baseDatos/database.service';
import { esJpeg, leerInspeccion, leerUuid, type Inspeccion } from '../utilidades/inspeccion';
import { reducirFoto } from '../utilidades/reducir-foto';
import { sesionCelular } from '../utilidades/sesion';

export interface FotoRegistrada { fechaOperativa: string; recibida: boolean }

/** Guarda inspecciones cerradas y sus fotos. Repetir un envío no duplica ni modifica lo guardado. */
@Injectable()
export class InspeccionesService {
  private readonly logger = new Logger(InspeccionesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  /** Devuelve las fotos que aún faltan, para que el celular continúe donde se quedó. */
  async recibir(body: unknown, authorization?: string): Promise<{ id: string; fotosPendientes: string[] }> {
    const session = this.sesion(authorization);
    const inspeccion = leerInspeccion(body, session.deviceId);
    const pendientes = await this.intentar('guardar la inspección',
      () => this.guardar(session.deviceId, session.sub, inspeccion));
    return { id: inspeccion.id, fotosPendientes: pendientes.map((id) => id.toLowerCase()) };
  }

  async recibirFoto(
    inspeccionId: unknown, fotoId: unknown, contenido: unknown, authorization?: string,
  ): Promise<{ id: string }> {
    const session = this.sesion(authorization);
    const inspeccion = leerUuid(inspeccionId, 'Inspección');
    const foto = leerUuid(fotoId, 'Fotografía');
    if (!esJpeg(contenido)) throw new BadRequestException('La fotografía debe ser JPEG.');
    const raiz = this.config.get<string>('checklist.photosDir', '');
    if (!raiz || !isAbsolute(raiz)) {
      this.logger.error('Falta CHECKLIST_FOTOS_DIR (ruta completa) en la configuración.');
      throw new ServiceUnavailableException('El servidor aún no puede guardar fotografías.');
    }
    const registrada = await this.intentar('consultar la fotografía',
      () => this.buscarFoto(session.deviceId, inspeccion, foto));
    if (!registrada) throw new ConflictException('Esa fotografía no pertenece a una inspección recibida.');

    const carpeta = join(raiz, registrada.fechaOperativa, inspeccion);
    const destino = join(carpeta, `${foto}.jpg`);
    if (registrada.recibida && await stat(destino).then(() => true, () => false)) return { id: foto };
    await this.intentar('guardar la fotografía', async () => {
      // De aquí salen también la copia de la carpeta compartida y el PDF: las tres ocupan menos
      const guardada = await reducirFoto(contenido);
      await mkdir(carpeta, { recursive: true });
      const temporal = join(carpeta, `${foto}.${randomUUID()}.tmp`);
      try {
        await writeFile(temporal, guardada, { flush: true });
        await rename(temporal, destino);
      } catch (error) {
        await rm(temporal, { force: true });
        throw error;
      }
      await this.confirmarFoto(session.deviceId, inspeccion, foto, guardada.length,
        createHash('sha256').update(guardada).digest('hex'));
    });
    return { id: foto };
  }

  private sesion(authorization?: string) {
    return sesionCelular(authorization, this.config.get<string>('auth.secret', ''));
  }

  /** 503 ante cualquier falla propia: el celular conserva todo y lo reintenta. */
  private async intentar<T>(accion: string, tarea: () => Promise<T>): Promise<T> {
    try {
      return await tarea();
    } catch (error) {
      this.logger.error(`No se pudo ${accion}: ${error instanceof Error ? error.message : 'error desconocido'}`);
      throw new ServiceUnavailableException(`No se pudo ${accion}. Se reintentará.`);
    }
  }

  protected async guardar(deviceId: string, usuarioSync: string, i: Inspeccion): Promise<string[]> {
    const request = (await this.database.pool).request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('id', sql.UniqueIdentifier, i.id)
      .input('fecha', sql.VarChar(10), i.fechaOperativa)
      .input('placa', sql.NVarChar(15), i.placa)
      .input('unidad', sql.Int, i.unidadId)
      .input('iniciada', sql.DateTime2(3), i.iniciada)
      .input('cerrada', sql.DateTime2(3), i.cerrada)
      .input('usuario', sql.NVarChar(128), i.usuario)
      .input('usuarioSync', sql.NVarChar(128), usuarioSync.slice(0, 128))
      .input('dni', sql.VarChar(8), i.dni)
      .input('inspector', sql.NVarChar(200), i.inspector)
      .input('hallazgos', sql.TinyInt, i.hallazgos)
      .input('riesgos', sql.TinyInt, i.riesgos)
      .input('json', sql.NVarChar(sql.MAX), i.json);
    i.fotos.forEach((foto, n) => request
      .input(`f${n}`, sql.UniqueIdentifier, foto.id)
      .input(`c${n}`, sql.TinyInt, foto.control));
    const fotos = i.fotos.length === 0 ? '' : `
        INSERT dbo.GPS_ChecklistFotos (device_id, inspeccion_id, foto_id, control)
        VALUES ${i.fotos.map((_, n) => `(@deviceId, @id, @f${n}, @c${n})`).join(', ')};`;
    const result = await request.query<{ foto_id: string }>(`
      SET NOCOUNT ON;
      SET XACT_ABORT ON;
      BEGIN TRANSACTION;
      IF NOT EXISTS (
        SELECT 1 FROM dbo.GPS_ChecklistInspecciones WITH (UPDLOCK, HOLDLOCK)
        WHERE device_id = @deviceId AND inspeccion_id = @id
      )
      BEGIN
        INSERT dbo.GPS_ChecklistInspecciones
          (device_id, inspeccion_id, fecha_operativa, placa, unidad_id, iniciada_utc, cerrada_utc,
           usuario, usuario_sync, inspector_dni, inspector_nombre, hallazgos, riesgos, datos_json)
        VALUES (@deviceId, @id, CONVERT(date, @fecha, 23), @placa, @unidad, @iniciada, @cerrada,
           @usuario, @usuarioSync, @dni, @inspector, @hallazgos, @riesgos, @json);${fotos}
      END;
      COMMIT TRANSACTION;
      SELECT foto_id FROM dbo.GPS_ChecklistFotos
      WHERE device_id = @deviceId AND inspeccion_id = @id AND recibida_utc IS NULL;`);
    return result.recordset.map((fila) => fila.foto_id);
  }

  protected async buscarFoto(deviceId: string, inspeccion: string, foto: string): Promise<FotoRegistrada | null> {
    const result = await (await this.database.pool).request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('id', sql.UniqueIdentifier, inspeccion)
      .input('foto', sql.UniqueIdentifier, foto)
      .query<{ fecha: string; recibida: number }>(`
        SELECT CONVERT(char(10), i.fecha_operativa, 23) AS fecha,
               CASE WHEN f.recibida_utc IS NULL THEN 0 ELSE 1 END AS recibida
        FROM dbo.GPS_ChecklistFotos f
        JOIN dbo.GPS_ChecklistInspecciones i
          ON i.device_id = f.device_id AND i.inspeccion_id = f.inspeccion_id
        WHERE f.device_id = @deviceId AND f.inspeccion_id = @id AND f.foto_id = @foto;`);
    const fila = result.recordset[0];
    return fila ? { fechaOperativa: fila.fecha, recibida: fila.recibida === 1 } : null;
  }

  protected async confirmarFoto(
    deviceId: string, inspeccion: string, foto: string, tamano: number, sha256: string,
  ): Promise<void> {
    await (await this.database.pool).request()
      .input('deviceId', sql.VarChar(128), deviceId)
      .input('id', sql.UniqueIdentifier, inspeccion)
      .input('foto', sql.UniqueIdentifier, foto)
      .input('tamano', sql.Int, tamano)
      .input('sha', sql.Char(64), sha256)
      .query(`
        UPDATE dbo.GPS_ChecklistFotos
        SET tamano_bytes = @tamano, sha256 = @sha, recibida_utc = sysutcdatetime()
        WHERE device_id = @deviceId AND inspeccion_id = @id AND foto_id = @foto;`);
  }
}
