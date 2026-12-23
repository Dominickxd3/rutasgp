import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { DatabaseService } from '../../../baseDatos/database.service';
import { leerFirma } from '../utilidades/conformidad';
import { leerUuid } from '../utilidades/inspeccion';
import { buscarProgramados, comparar } from '../utilidades/programado';
import { sesionCelular, type SesionCelular } from '../utilidades/sesion';

export interface ResumenChecklist {
  celular: string; id: string; fecha: string; placa: string; inspector: string; cerrada: Date;
  hallazgos: number; riesgos: number; supervisor: string | null; firmada: Date | null;
}
export interface DetalleGuardado { fecha: string; json: string; recibidas: string[]; supervisor: string | null; observacion: string | null; firmada: Date | null }
interface Clave { celular: string; id: string }

/** Lo que ve y firma el supervisor. El rol se consulta en la base en cada petición, no se confía en el celular. */
@Injectable()
export class SupervisionService {
  private readonly logger = new Logger(SupervisionService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async listar(estado: unknown, authorization?: string) {
    await this.autorizar(authorization);
    if (estado !== 'pendientes' && estado !== 'firmados') throw new BadRequestException('Estado inválido.');
    const filas = await this.intentar('consultar los checklists', () => this.buscarLista(estado === 'firmados'));
    const salidas = await buscarProgramados(this.database, filas.map((f) => f.fecha));
    return { checklists: filas.map((f) => ({ ...f, programado: comparar(salidas, f.placa, f.fecha, f.inspector), id: f.id.toLowerCase(), cerrada: f.cerrada.getTime(), firmada: f.firmada?.getTime() ?? null })) };
  }

  async detalle(celular: unknown, id: unknown, authorization?: string) {
    await this.autorizar(authorization);
    const d = await this.exigirDetalle(this.clave(celular, id));
    return {
      registro: JSON.parse(d.json) as unknown,
      fotosRecibidas: d.recibidas.map((f) => f.toLowerCase()),
      conformidad: d.firmada ? { supervisor: d.supervisor, observacion: d.observacion, firmada: d.firmada.getTime() } : null,
    };
  }

  async foto(celular: unknown, id: unknown, foto: unknown, authorization?: string): Promise<Buffer> {
    await this.autorizar(authorization);
    const clave = this.clave(celular, id);
    const fotoId = leerUuid(foto, 'Fotografía');
    const d = await this.exigirDetalle(clave);
    const raiz = this.config.get<string>('checklist.photosDir', '');
    if (!raiz || !isAbsolute(raiz)) throw new ServiceUnavailableException('El servidor aún no puede mostrar fotografías.');
    // La ruta sale de datos ya validados y registrados; nunca de texto libre del celular.
    if (!d.recibidas.some((f) => f.toLowerCase() === fotoId)) throw new NotFoundException('La fotografía aún no llega al servidor.');
    return readFile(join(raiz, d.fecha, clave.id, `${fotoId}.jpg`))
      .catch(() => { throw new NotFoundException('No se encontró la fotografía.'); });
  }

  /** Una sola conformidad por checklist. Repetir el envío del mismo supervisor no la duplica. */
  async firmar(celular: unknown, id: unknown, body: unknown, authorization?: string): Promise<{ supervisor: string }> {
    const session = await this.autorizar(authorization);
    const clave = this.clave(celular, id);
    const { firma, observacion } = leerFirma(body);
    await this.exigirDetalle(clave);
    const guardada = await this.intentar('guardar la conformidad',
      () => this.guardar(clave, session, JSON.stringify(firma), observacion));
    if (guardada.usuario.toLowerCase() !== session.sub.toLowerCase()) {
      throw new ConflictException(`Este checklist ya fue firmado por ${guardada.nombre}.`);
    }
    return { supervisor: guardada.nombre };
  }

  private clave(celular: unknown, id: unknown): Clave {
    if (typeof celular !== 'string' || !celular || celular.length > 128) throw new BadRequestException('Celular inválido.');
    return { celular, id: leerUuid(id, 'Inspección') };
  }

  private async autorizar(authorization?: string): Promise<SesionCelular> {
    const session = sesionCelular(authorization, this.config.get<string>('auth.secret', ''));
    if (!(await this.intentar('comprobar el rol', () => this.esSupervisor(session)))) {
      throw new ForbiddenException('Solo un supervisor puede revisar los checklists.');
    }
    return session;
  }

  private async exigirDetalle(clave: Clave): Promise<DetalleGuardado> {
    const d = await this.intentar('consultar el checklist', () => this.buscarDetalle(clave));
    if (!d) throw new NotFoundException('No se encontró el checklist.');
    return d;
  }

  private async intentar<T>(accion: string, tarea: () => Promise<T>): Promise<T> {
    try {
      return await tarea();
    } catch (error) {
      this.logger.error(`No se pudo ${accion}: ${error instanceof Error ? error.message : 'error desconocido'}`);
      throw new ServiceUnavailableException(`No se pudo ${accion}. Intente de nuevo.`);
    }
  }

  protected async esSupervisor(session: SesionCelular): Promise<boolean> {
    const result = await (await this.database.pool).request()
      .input('cuenta', sql.VarChar(150), session.sub.slice(0, 150))
      .input('google', sql.Bit, session.src === 'google')
      .query<{ n: number }>(`
        SELECT CASE WHEN @google = 1
          THEN (SELECT COUNT(*) FROM dbo.GPS_CuentasGoogleMoviles
                WHERE correo = @cuenta AND estado = 'APROBADA' AND rol IN ('SUPERVISOR', 'ADMIN'))
          ELSE (SELECT COUNT(*) FROM dbo.Tab_SYS_Usuarios
                WHERE User_Logon = @cuenta AND User_Estado = '1'
                  AND (User_EsAdmin = 1 OR LOWER(LTRIM(RTRIM(Rol))) = 'supervisor'))
        END AS n;`);
    return Number(result.recordset[0]?.n ?? 0) > 0;
  }

  protected async buscarLista(firmados: boolean): Promise<ResumenChecklist[]> {
    const result = await (await this.database.pool).request().query<ResumenChecklist>(`
      SELECT TOP (200) i.device_id AS celular, CONVERT(char(36), i.inspeccion_id) AS id,
        CONVERT(char(10), i.fecha_operativa, 23) AS fecha, i.placa, i.inspector_nombre AS inspector,
        i.cerrada_utc AS cerrada, i.hallazgos, i.riesgos, c.supervisor_nombre AS supervisor, c.firmada_utc AS firmada
      FROM dbo.GPS_ChecklistInspecciones i
      LEFT JOIN dbo.GPS_ChecklistConformidades c ON c.device_id = i.device_id AND c.inspeccion_id = i.inspeccion_id
      WHERE c.inspeccion_id IS ${firmados ? 'NOT NULL' : 'NULL'}
      ORDER BY i.cerrada_utc DESC;`);
    return result.recordset;
  }

  protected async buscarDetalle({ celular, id }: Clave): Promise<DetalleGuardado | null> {
    const pedir = async () => (await this.database.pool).request()
      .input('celular', sql.VarChar(128), celular).input('id', sql.UniqueIdentifier, id);
    const result = await (await pedir()).query<Omit<DetalleGuardado, 'recibidas'>>(`
      SELECT CONVERT(char(10), i.fecha_operativa, 23) AS fecha, i.datos_json AS json,
        c.supervisor_nombre AS supervisor, c.observacion, c.firmada_utc AS firmada
      FROM dbo.GPS_ChecklistInspecciones i
      LEFT JOIN dbo.GPS_ChecklistConformidades c ON c.device_id = i.device_id AND c.inspeccion_id = i.inspeccion_id
      WHERE i.device_id = @celular AND i.inspeccion_id = @id;`);
    if (!result.recordset[0]) return null;
    const fotos = await (await pedir()).query<{ foto: string }>(`
      SELECT CONVERT(char(36), foto_id) AS foto FROM dbo.GPS_ChecklistFotos
      WHERE device_id = @celular AND inspeccion_id = @id AND recibida_utc IS NOT NULL;`);
    return { ...result.recordset[0], recibidas: fotos.recordset.map((f) => f.foto) };
  }

  /** Al firmar, el PDF vuelve a quedar pendiente para que la carpeta muestre la conformidad. */
  protected async guardar(
    { celular, id }: Clave, session: SesionCelular, firma: string, observacion: string,
  ): Promise<{ usuario: string; nombre: string }> {
    const result = await (await this.database.pool).request()
      .input('celular', sql.VarChar(128), celular)
      .input('id', sql.UniqueIdentifier, id)
      .input('usuario', sql.NVarChar(150), session.sub.slice(0, 150))
      .input('nombre', sql.NVarChar(200), session.name.slice(0, 200))
      .input('observacion', sql.NVarChar(500), observacion)
      .input('firma', sql.NVarChar(sql.MAX), firma)
      .query<{ usuario: string; nombre: string }>(`
        SET NOCOUNT ON;
        SET XACT_ABORT ON;
        BEGIN TRANSACTION;
        IF NOT EXISTS (
          SELECT 1 FROM dbo.GPS_ChecklistConformidades WITH (UPDLOCK, HOLDLOCK)
          WHERE device_id = @celular AND inspeccion_id = @id
        )
        BEGIN
          INSERT dbo.GPS_ChecklistConformidades
            (device_id, inspeccion_id, supervisor_usuario, supervisor_nombre, observacion, firma_json)
          VALUES (@celular, @id, @usuario, @nombre, @observacion, @firma);
          UPDATE dbo.GPS_ChecklistInspecciones SET en_carpeta_utc = NULL
          WHERE device_id = @celular AND inspeccion_id = @id;
        END;
        COMMIT TRANSACTION;
        SELECT supervisor_usuario AS usuario, supervisor_nombre AS nombre FROM dbo.GPS_ChecklistConformidades
        WHERE device_id = @celular AND inspeccion_id = @id;`);
    return result.recordset[0];
  }
}
