import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

import { DatabaseService } from '../../../baseDatos/database.service';
import { leerRango } from '../../checklist/utilidades/consulta';
import { esJpeg, leerUuid } from '../../checklist/utilidades/inspeccion';
import { reducirFoto } from '../../checklist/utilidades/reducir-foto';
import { sesionCelular } from '../../checklist/utilidades/sesion';
import { ClientGeofencesService } from '../../geocercasClientes/servicios/client-geofences.service';
import type { ClientGeofence } from '../../geocercasClientes/validaciones/client-geofences.validation';
import {
  compararGeocerca, enLima, idPedido, pdfEntrega, posicion, rutasEntrega, type EntregaGuardada, type FotoEntrega, type PedidoEntregado,
} from '../utilidades/reporte-entrega';
import { DespachoCelularService } from './despacho-celular.service';

const CADA_MS = 60_000;
const REINTENTO_MS = 60 * 60_000;
const MAXIMO = 500;

/**
 * Fotos y firma de cada entrega: se guardan en el servidor y se copian a la carpeta compartida, con su PDF.
 * Lo que falta copiar queda anotado en disco (_pendientes) y se reintenta cada minuto.
 */
@Injectable()
export class EvidenciasEntregaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EvidenciasEntregaService.name);
  private timer: NodeJS.Timeout | null = null;
  private trabajando = false;
  private ultimoAviso = '';
  private readonly espera = new Map<string, number>();

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly despachos: DespachoCelularService,
    private readonly geocercas: ClientGeofencesService,
  ) {}

  onModuleInit(): void {
    // Solo en la copia principal del balanceador, igual que los checklists
    if (!this.local || !this.compartida || !this.config.get<boolean>('collection.enabled', true)) return;
    this.timer = setInterval(() => void this.copiarPendientes(), CADA_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private ruta(clave: string): string {
    const raiz = this.config.get<string>(clave, '');
    return raiz && isAbsolute(raiz) ? raiz : '';
  }
  private get local(): string {
    const raiz = this.ruta('checklist.photosDir');
    return raiz && join(raiz, 'entregas');
  }
  private get compartida(): string { return this.ruta('checklist.carpetaDir'); }
  private carpeta(e: Pick<EntregaGuardada, 'id' | 'confirmedTimestamp'>): string {
    return join(this.local, enLima(e.confirmedTimestamp).fecha, e.id.toLowerCase());
  }

  async recibir(entrega: unknown, evidencia: unknown, tipo: unknown, contenido: unknown, authorization?: string): Promise<{ id: string }> {
    const session = sesionCelular(authorization, this.config.get<string>('auth.secret', ''));
    const entregaId = leerUuid(entrega, 'Entrega');
    const id = leerUuid(evidencia, 'Fotografía');
    if (typeof tipo !== 'string' || !/^[A-Z_]{3,30}$/.test(tipo)) throw new BadRequestException('Tipo de fotografía inválido.');
    if (!esJpeg(contenido)) throw new BadRequestException('La fotografía debe ser JPEG.');
    if (!this.local) throw new ServiceUnavailableException('El servidor aún no puede guardar fotografías.');
    const guardada = await this.intentar('consultar la entrega', () => this.buscar(entregaId, session.deviceId));
    if (!guardada) throw new ConflictException('Esa fotografía no pertenece a una entrega recibida.');
    const destino = join(this.carpeta(guardada), `${id}.${tipo}.jpg`);
    if (!await stat(destino).then(() => true, () => false)) {
      await this.intentar('guardar la fotografía', async () => this.escribir(destino, await reducirFoto(contenido)));
    }
    await this.porCopiar(entregaId);
    return { id };
  }

  /** Anota que el PDF de la entrega debe rehacerse. Nunca impide recibir la entrega. */
  async porCopiar(id: string): Promise<void> {
    if (!this.local || !this.compartida) return;
    try {
      const marca = join(this.local, '_pendientes', id.toLowerCase());
      await mkdir(dirname(marca), { recursive: true });
      await writeFile(marca, randomUUID());
    } catch (error) {
      this.logger.error(`No se pudo anotar la entrega ${id} para copiarla: ${error instanceof Error ? error.message : error}`);
    }
  }

  async copiarPendientes(): Promise<number> {
    if (this.trabajando || !this.local || !this.compartida) return 0;
    this.trabajando = true;
    let copiadas = 0;
    try {
      const carpeta = join(this.local, '_pendientes');
      const ids = (await readdir(carpeta).catch(() => [] as string[])).filter((id) => (this.espera.get(id) ?? 0) <= Date.now()).slice(0, 50);
      if (!ids.length) return 0;
      // Si falta la carpeta principal es que la red o el permiso fallan: se reintenta todo en un minuto
      await stat(this.compartida);
      const geocercas = await this.geocercas.list();
      for (const id of ids) {
        const marca = join(carpeta, id);
        const antes = await readFile(marca, 'utf8');
        try {
          await this.copiar(id, geocercas);
          this.espera.delete(id);
          // Si llegó otra foto mientras tanto, la marca cambió y se vuelve a copiar
          if (await readFile(marca, 'utf8') === antes) await rm(marca);
          copiadas += 1;
        } catch (error) {
          await stat(this.compartida);
          this.espera.set(id, Date.now() + REINTENTO_MS);
          this.logger.error(`No se pudo copiar la entrega ${id}: ${error instanceof Error ? error.message : error}`);
        }
      }
      this.ultimoAviso = '';
    } catch (error) {
      const mensaje = `Entregas pendientes de copiar: ${error instanceof Error ? error.message : error}`;
      if (mensaje !== this.ultimoAviso) this.logger.warn(mensaje);
      this.ultimoAviso = mensaje;
    } finally {
      this.trabajando = false;
    }
    return copiadas;
  }

  private async copiar(id: string, geocercas: ClientGeofence[]): Promise<void> {
    const e = await this.buscar(id);
    if (!e) throw new Error('no está en la base');
    const pedido = (await this.pedidos([e])).get(idPedido(e) ?? 0) ?? this.sinPedido(e);
    const rutas = rutasEntrega(this.compartida, e, pedido);
    const fotos = [];
    for (const f of await this.fotos(e)) {
      const datos = await readFile(this.archivo(e, f));
      fotos.push({ ...f, datos });
      const destino = rutas.foto(f);
      if (!await stat(destino).then(() => true, () => false)) await this.escribir(destino, datos);
    }
    await this.escribir(rutas.pdf, pdfEntrega(e, pedido, compararGeocerca(e, pedido.clienteId, geocercas), fotos));
  }

  /** Entregas de esas jornadas con su ubicación, la geocerca del cliente y las fotos recibidas. */
  async listar(from: unknown, to: unknown) {
    const { desde, hasta } = leerRango(from, to);
    const [entregas, geocercas] = await Promise.all([this.buscarEntre(desde, hasta), this.geocercas.list()]);
    const visibles = entregas.slice(0, MAXIMO);
    // Sin el ERP la lista sigue sirviendo: solo faltan el número y el cliente
    const pedidos = await this.pedidos(visibles).catch(() => new Map<number, PedidoEntregado>());
    return {
      truncated: entregas.length > MAXIMO,
      deliveries: await Promise.all(visibles.map(async (e) => {
        const p = pedidos.get(idPedido(e) ?? 0) ?? this.sinPedido(e);
        const { estado, metros, geocerca } = compararGeocerca(e, p.clienteId, geocercas);
        return {
          id: e.id.toLowerCase(), confirmedAt: new Date(e.confirmedTimestamp).toISOString(), plate: e.plate, orderId: idPedido(e), order: p.numero,
          customerId: p.clienteId, customer: p.cliente, result: e.result, receiver: e.receiverName, notes: e.notes, position: posicion(e),
          geofence: { status: estado, meters: metros, name: geocerca }, photos: (await this.fotos(e)).map((f) => ({ id: f.id, type: f.tipo })),
        };
      })),
    };
  }

  async foto(entrega: unknown, foto: unknown): Promise<Buffer> {
    const fotoId = leerUuid(foto, 'Fotografía');
    const e = await this.exigir(entrega);
    const f = (await this.fotos(e)).find(({ id }) => id === fotoId);
    if (!f) throw new NotFoundException('La fotografía aún no llega al servidor.');
    return readFile(this.archivo(e, f));
  }

  async pdf(entrega: unknown): Promise<{ name: string; content: Buffer }> {
    const e = await this.exigir(entrega);
    const p = (await this.pedidos([e]).catch(() => new Map<number, PedidoEntregado>())).get(idPedido(e) ?? 0) ?? this.sinPedido(e);
    const fotos = await Promise.all((await this.fotos(e)).map(async (f) => ({ ...f, datos: await readFile(this.archivo(e, f)) })));
    return {
      name: `Entrega ${e.plate} ${enLima(e.confirmedTimestamp).fecha} pedido ${p.numero}.pdf`,
      content: pdfEntrega(e, p, compararGeocerca(e, p.clienteId, await this.geocercas.list()), fotos),
    };
  }

  private async exigir(entrega: unknown): Promise<EntregaGuardada> {
    const e = await this.buscar(leerUuid(entrega, 'Entrega'));
    if (!e) throw new NotFoundException('Esa entrega no existe.');
    return e;
  }

  private sinPedido(e: EntregaGuardada): PedidoEntregado {
    const cliente = Number(e.clientId);
    return { numero: String(idPedido(e) ?? e.destinationId), cliente: 'Cliente sin nombre', clienteId: Number.isInteger(cliente) && cliente > 0 ? cliente : null };
  }

  private async pedidos(entregas: EntregaGuardada[]): Promise<Map<number, PedidoEntregado>> {
    const ids = entregas.map(idPedido).filter((id) => id !== null);
    return ids.length ? this.despachos.resumir(ids) : new Map();
  }

  private archivo(e: EntregaGuardada, f: FotoEntrega): string { return join(this.carpeta(e), `${f.id}.${f.tipo}.jpg`); }

  private async fotos(e: EntregaGuardada): Promise<FotoEntrega[]> {
    const nombres = this.local ? await readdir(this.carpeta(e)).catch(() => [] as string[]) : [];
    return nombres.flatMap((nombre) => {
      const partes = /^([0-9a-f-]{36})\.([A-Z_]{3,30})\.jpg$/.exec(nombre);
      return partes ? [{ id: partes[1], tipo: partes[2] }] : [];
    });
  }

  /** Nadie ve un archivo a medias: se escribe con otro nombre y luego se renombra. */
  private async escribir(destino: string, datos: Buffer): Promise<void> {
    await mkdir(dirname(destino), { recursive: true });
    const temporal = join(dirname(destino), `${randomUUID()}.tmp`);
    try {
      await writeFile(temporal, datos, { flush: true });
      await rename(temporal, destino);
    } catch (error) {
      await rm(temporal, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  /** 503 ante una falla propia: el celular conserva la foto y la reintenta. */
  private async intentar<T>(accion: string, tarea: () => Promise<T>): Promise<T> {
    try {
      return await tarea();
    } catch (error) {
      this.logger.error(`No se pudo ${accion}: ${error instanceof Error ? error.message : error}`);
      throw new ServiceUnavailableException(`No se pudo ${accion}. Se reintentará.`);
    }
  }

  protected async buscar(id: string, deviceId: string | null = null): Promise<EntregaGuardada | null> {
    const { recordset } = await (await this.database.pool).request()
      .input('id', sql.UniqueIdentifier, id).input('celular', sql.VarChar(128), deviceId)
      .query<{ json: string }>(`
        SELECT TOP (1) datos_json AS json FROM dbo.GPS_EntregasMoviles
        WHERE entrega_id = @id AND (@celular IS NULL OR device_id = @celular);`);
    return recordset[0] ? JSON.parse(recordset[0].json) as EntregaGuardada : null;
  }

  protected async buscarEntre(desde: string, hasta: string): Promise<EntregaGuardada[]> {
    const { recordset } = await (await this.database.pool).request()
      .input('desde', sql.DateTime2(3), new Date(`${desde}T05:00:00Z`))
      .input('hasta', sql.DateTime2(3), new Date(Date.parse(`${hasta}T05:00:00Z`) + 24 * 3_600_000))
      .query<{ json: string }>(`
        SELECT TOP (${MAXIMO + 1}) datos_json AS json FROM dbo.GPS_EntregasMoviles
        WHERE confirmada_utc >= @desde AND confirmada_utc < @hasta ORDER BY confirmada_utc DESC;`);
    return recordset.map(({ json }) => JSON.parse(json) as EntregaGuardada);
  }
}
