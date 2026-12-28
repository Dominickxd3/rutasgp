import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';
import { readFile, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { escribirArchivo } from '../../../comun/archivos/escribir-archivo';
import { esJpeg, reducirFoto, sesionCelular } from '../../checklist/checklist.module';
import { CAMION_DEL_CELULAR, GUARDAR_FOTO, GUARDAR_RECEPCION } from '../consultas/trasbordos.queries';
import type { TipoFoto, Trasbordo } from '../tipos/trasbordo.types';
import { fotosDe, fotosDelRol, paraCelular } from '../utilidades/evidencia';
import { TrasbordosService } from './trasbordos.service';

export interface NuevaFoto { transferId: number; id: string; type: TipoFoto; content: unknown; takenAt: Date | null; position: { latitude: number; longitude: number } | null }

/** Fotografías de los trasbordos y la conformidad de quien recibe. El archivo va al servidor; la base guarda quién, cuándo y dónde. */
@Injectable()
export class EvidenciasTrasbordoService {
  private readonly logger = new Logger(EvidenciasTrasbordoService.name);

  constructor(private readonly database: DatabaseService, private readonly config: ConfigService, private readonly trasbordos: TrasbordosService) {}

  async desdeWeb(foto: NuevaFoto, usuario: string): Promise<{ id: string }> {
    const t = await this.exigir(foto.transferId);
    if (!fotosDe(t.type).includes(foto.type)) throw new BadRequestException('Esa fotografía no corresponde a este tipo de trasbordo.');
    return this.guardar(foto, 'WEB', usuario);
  }

  /** Cada chofer solo prueba lo suyo: quien entrega y quien recibe envían fotos distintas. */
  async desdeCelular(foto: NuevaFoto, authorization?: string): Promise<{ id: string }> {
    const { transfer, vehicle, name } = await this.delCelular(foto.transferId, authorization);
    const rol = transfer.from.vehicleId === vehicle ? 'ENTREGA' : 'RECEPCION';
    if (!fotosDelRol(transfer.type, rol).includes(foto.type)) throw new BadRequestException('Esa fotografía no corresponde a este camión.');
    return this.guardar(foto, 'APP', name);
  }

  async confirmar(recepcion: { id: number; ok: boolean; note: string | null; at: Date }, authorization?: string): Promise<void> {
    const { transfer, vehicle, name } = await this.delCelular(recepcion.id, authorization);
    if (transfer.to?.vehicleId !== vehicle) throw new ConflictException('Solo confirma el camión que recibió los pedidos.');
    await this.intentar('guardar la recepción', async () => (await this.peticion()).input('id', sql.Int, recepcion.id).input('conforme', sql.Bit, recepcion.ok)
      .input('nota', sql.NVarChar(500), recepcion.note).input('usuario', sql.NVarChar(128), name.slice(0, 128))
      .input('recibido', sql.DateTime2(3), recepcion.at).query(GUARDAR_RECEPCION));
  }

  async foto(transferId: number, id: string): Promise<Buffer> {
    const t = await this.trasbordos.uno(transferId);
    if (!t?.photos.some((foto) => foto.id === id)) throw new NotFoundException('Esa fotografía no existe.');
    return readFile(this.archivo(transferId, id)).catch(() => { throw new NotFoundException('La fotografía no está en el servidor.'); });
  }

  private async guardar(foto: NuevaFoto, origen: 'WEB' | 'APP', usuario: string): Promise<{ id: string }> {
    if (!esJpeg(foto.content)) throw new BadRequestException('La fotografía debe ser JPEG.');
    const contenido = foto.content;
    const destino = this.archivo(foto.transferId, foto.id);
    await this.intentar('guardar la fotografía', async () => {
      // Primero el archivo: si la base falla se reintenta con el mismo identificador
      if (!await stat(destino).then(() => true, () => false)) await escribirArchivo(destino, await reducirFoto(contenido));
      await (await this.peticion()).input('foto', sql.UniqueIdentifier, foto.id).input('id', sql.Int, foto.transferId).input('tipo', sql.VarChar(12), foto.type)
        .input('origen', sql.VarChar(3), origen).input('usuario', sql.NVarChar(128), usuario.slice(0, 128)).input('tomada', sql.DateTime2(3), foto.takenAt)
        .input('latitud', sql.Decimal(9, 6), foto.position?.latitude ?? null).input('longitud', sql.Decimal(9, 6), foto.position?.longitude ?? null).query(GUARDAR_FOTO);
    });
    return { id: foto.id };
  }

  private archivo(transferId: number, id: string): string {
    const raiz = this.config.get<string>('checklist.photosDir', '');
    if (!raiz || !isAbsolute(raiz)) throw new ServiceUnavailableException('El servidor aún no puede guardar fotografías.');
    return join(raiz, 'trasbordos', String(transferId), `${id}.jpg`);
  }

  private async exigir(id: number): Promise<Trasbordo> {
    await this.trasbordos.exigirTablas();
    const t = await this.trasbordos.uno(id);
    if (!t || t.cancelled) throw new ConflictException('Ese trasbordo no existe o fue anulado.');
    return t;
  }

  private async delCelular(id: number, authorization?: string): Promise<{ transfer: Trasbordo; vehicle: number; name: string }> {
    const { deviceId, name } = sesionCelular(authorization, this.config.get<string>('auth.secret', ''));
    const transfer = await this.exigir(id);
    const { recordset } = await (await this.peticion()).input('celular', sql.VarChar(128), deviceId).query<{ id: number }>(CAMION_DEL_CELULAR);
    const vehicle = recordset[0]?.id;
    if (!vehicle || !paraCelular(transfer, vehicle)) throw new ConflictException('Ese trasbordo no es de su camión.');
    return { transfer, vehicle, name };
  }

  /** 503 ante una falla propia: la app conserva el envío y lo reintenta. */
  private async intentar(accion: string, tarea: () => Promise<unknown>): Promise<void> {
    try {
      await tarea();
    } catch (error) {
      this.logger.error(`No se pudo ${accion}: ${error instanceof Error ? error.message : error}`);
      throw new ServiceUnavailableException(`No se pudo ${accion}. Se reintentará.`);
    }
  }

  private async peticion(): Promise<sql.Request> { return sqlRequest(await this.database.pool, 10_000); }
}
