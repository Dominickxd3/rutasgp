import { ConflictException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { ProgramacionService } from '../../programacionDespacho/programacion-despacho.module';
import {
  ANULAR, datosErpQuery, GUARDAR_MARCAS, GUARDAR_POSICIONES, LEER_DE_PEDIDOS, LEER_DEL_CAMION, LEER_ENTRE_FECHAS, LEER_MARCAS, LEER_MARCAS_RECIENTES,
  LEER_REGISTRADOS, LEER_UNO, PENDIENTES_AL_VOLVER, POSICIONES, REGISTRAR, TRASBORDOS_LISTOS,
} from '../consultas/trasbordos.queries';
import type {
  AvisoTrasbordo, DestinoPrevisto, MarcaTrasbordo, NuevoTrasbordo, TipoTrasbordo, Trasbordo, TrasbordoCelular, TrasbordosDelCamion,
} from '../tipos/trasbordo.types';
import { avisosDeEvidencia, ESPERA_EVIDENCIA_MIN, metrosEntre, paraCelular } from '../utilidades/evidencia';
import { armarTrasbordos, type FilaFoto, type FilaPedido, type FilaTrasbordo } from '../utilidades/filas-trasbordo';
import { pedidosXml, type DatosPedido } from '../utilidades/pedidos-xml';

/** Cuánto tiempo sigue viendo el celular un trasbordo, para completar sus fotos aunque haya estado sin señal. */
const VISIBLE_EN_CELULAR_MS = 48 * 3_600_000;
const ERRORES: Record<number, string> = {
  50951: 'La orden de despacho de origen fue reabierta o cambió. Actualice y vuelva a intentar.',
  50952: 'Uno de los pedidos ya no está en esa orden. Actualice y vuelva a intentar.',
  50953: 'Uno de los pedidos ya fue entregado: no puede pasar a otro vehículo.',
  50954: 'La orden del camión que recibe cambió. Actualice y vuelva a intentar.',
  50955: 'Ese trasbordo ya estaba anulado.',
  50956: 'No se puede anular: los pedidos ya se entregaron, pasaron a otro camión o la orden de origen se reabrió.',
};

@Injectable()
export class TrasbordosService {
  private readonly logger = new Logger(TrasbordosService.name);
  private activado = false;

  constructor(private readonly database: DatabaseService, private readonly programacion: ProgramacionService) {}

  /** false = falta aplicar el script 051: todo lo demás sigue igual. */
  async listos(): Promise<boolean> {
    if (this.activado) return true;
    const { recordset } = await (await this.peticion(5_000)).query<{ listos: number }>(TRASBORDOS_LISTOS);
    return (this.activado = recordset[0]?.listos === 1);
  }

  async exigirTablas(): Promise<void> {
    if (!(await this.listos())) throw new ServiceUnavailableException('Los trasbordos todavía no están activados en la base.');
  }

  async listar(desde: string, hasta: string): Promise<{ ready: boolean; transfers: Trasbordo[]; plans: MarcaTrasbordo[] }> {
    if (!(await this.listos())) return { ready: false, transfers: [], plans: [] };
    const [transfers, marcas] = await Promise.all([
      this.leer((r) => r.input('desde', sql.Date, new Date(`${desde}T00:00:00Z`)).input('hasta', sql.Date, new Date(`${hasta}T00:00:00Z`)), LEER_ENTRE_FECHAS),
      (await this.peticion(10_000)).query<MarcaTrasbordo>(LEER_MARCAS_RECIENTES),
    ]);
    return { ready: true, transfers, plans: marcas.recordset };
  }

  async uno(id: number): Promise<Trasbordo | null> {
    if (!(await this.listos())) return null;
    return (await this.leer((r) => r.input('id', sql.Int, id), LEER_UNO))[0] ?? null;
  }

  /** Distancia entre dos camiones a una hora, para avisar antes de registrar. null = falta el GPS de alguno. */
  async distancia(a: number, b: number, at: Date): Promise<{ meters: number | null }> {
    const { recordset } = await (await this.peticion(10_000)).input('a', sql.Int, a).input('b', sql.Int, b).input('at', sql.DateTime2(3), at)
      .query<{ vehiculo: number; latitude: number; longitude: number }>(POSICIONES);
    const [uno, otro] = [a, b].map((id) => recordset.find(({ vehiculo }) => vehiculo === id));
    return { meters: uno && otro ? metrosEntre(uno, otro) : null };
  }

  async registrar(nuevo: NuevoTrasbordo, usuario: string): Promise<{ id: number }> {
    await this.exigirTablas();
    const pedidos = await this.datos(nuevo.orders);
    const { truck } = nuevo;
    // Un camión sin orden no puede recibir: primero se programa su salida y la orden nace con estos pedidos
    const salida = truck && 'vehicleId' in truck
      ? await this.programacion.guardar({ date: nuevo.date, vehicleId: truck.vehicleId, departureId: truck.departureId, time: truck.time, returnTime: null,
        driverId: truck.driverId, assistantId: truck.assistantId }, usuario) : null;
    let id: number;
    try {
      const { recordset } = await (await this.peticion(20_000, usuario))
        .input('origen', sql.Int, nuevo.orderId).input('fecha', sql.Date, new Date(`${nuevo.date}T00:00:00Z`)).input('pedidos', sql.Xml, pedidosXml(pedidos))
        .input('tipo', sql.VarChar(10), nuevo.type).input('motivo', sql.VarChar(20), nuevo.reason).input('nota', sql.NVarChar(500), nuevo.note)
        .input('ocurrido', sql.DateTime2(3), nuevo.at).input('salida', sql.Int, salida)
        .input('destino', sql.Int, truck && 'orderId' in truck ? truck.orderId : null)
        .input('placa', sql.NVarChar(15), nuevo.plate).input('receptor', sql.NVarChar(150), nuevo.receiver).input('documento', sql.NVarChar(20), nuevo.document)
        .input('agencia', sql.NVarChar(150), nuevo.agency).input('comprobante', sql.NVarChar(60), nuevo.voucher)
        .query<{ id: number }>(REGISTRAR);
      id = recordset[0].id;
    } catch (error) {
      // La salida que se acababa de crear quedaría suelta
      if (salida !== null && truck && 'vehicleId' in truck && truck.departureId === null) {
        await this.programacion.quitar(nuevo.date, truck.vehicleId, salida, usuario).catch((fallo) => this.logger.warn(`Quedó una salida sin usar (${salida}): ${fallo}`));
      }
      throw this.explicar(error);
    }
    await (await this.peticion(10_000)).input('id', sql.Int, id).query(GUARDAR_POSICIONES)
      .catch((error) => this.logger.warn(`Trasbordo ${id} sin posiciones: ${error instanceof Error ? error.message : error}`));
    return { id };
  }

  async anular(id: number, motivo: string, usuario: string): Promise<void> {
    await this.exigirTablas();
    try {
      await (await this.peticion(20_000, usuario)).input('id', sql.Int, id).input('motivo', sql.NVarChar(300), motivo).query(ANULAR);
    } catch (error) {
      throw this.explicar(error);
    }
  }

  async marcar(marca: { orders: number[]; to: DestinoPrevisto; agency: string | null; place: string | null }, usuario: string): Promise<void> {
    await this.exigirTablas();
    await (await this.peticion(10_000, usuario)).input('pedidos', sql.Xml, pedidosXml(marca.orders.map((id) => ({ id }))))
      .input('destino', sql.VarChar(10), marca.to).input('agencia', sql.NVarChar(150), marca.agency).input('lugar', sql.NVarChar(250), marca.place).query(GUARDAR_MARCAS);
  }

  /** Lo que cambia en la lista de pedidos de un camión: los que ya recibió otro, los previstos y los que llegaron de otro camión. */
  async delCamion(idVehiculo: number, pedidos: number[]): Promise<TrasbordosDelCamion> {
    const vacio: TrasbordosDelCamion = { entregados: new Set(), previstos: new Map(), recibidos: new Map() };
    if (!pedidos.length || !(await this.listos())) return vacio;
    const xml = pedidosXml(pedidos.map((id) => ({ id })));
    const [hechos, marcas] = await Promise.all([
      (await this.peticion(5_000)).input('pedidos', sql.Xml, xml).query<{ pedido: number; tipo: TipoTrasbordo; destino: number | null; placa: string }>(LEER_DE_PEDIDOS),
      (await this.peticion(5_000)).input('pedidos', sql.Xml, xml).query<MarcaTrasbordo>(LEER_MARCAS),
    ]);
    for (const { pedido, tipo, destino, placa } of hechos.recordset) {
      if (tipo !== 'PROPIO') vacio.entregados.add(pedido);
      else if (destino === idVehiculo) vacio.recibidos.set(pedido, placa);
    }
    for (const marca of marcas.recordset) if (marca.to !== 'NINGUNO') vacio.previstos.set(marca.orderId, marca);
    return vacio;
  }

  /** undefined = no se pudo consultar: el celular conserva los que tenía. */
  async paraCelular(idVehiculo: number, ahora = Date.now()): Promise<TrasbordoCelular[] | undefined> {
    try {
      if (!(await this.listos())) return [];
      const lista = await this.leer((r) => r.input('vehiculo', sql.Int, idVehiculo).input('desde', sql.DateTime2(3), new Date(ahora - VISIBLE_EN_CELULAR_MS)), LEER_DEL_CAMION);
      return lista.flatMap((t) => paraCelular(t, idVehiculo) ?? []);
    } catch (error) {
      this.logger.warn(`Sin trasbordos para el camión ${idVehiculo}: ${error instanceof Error ? error.message : error}`);
      return undefined;
    }
  }

  async avisos(from: Date, to: Date): Promise<AvisoTrasbordo[]> {
    if (!(await this.listos())) return [];
    const espera = ESPERA_EVIDENCIA_MIN * 60_000;
    const [registrados, pendientes] = await Promise.all([
      this.leer((r) => r.input('desde', sql.DateTime2(3), new Date(from.getTime() - espera)).input('hasta', sql.DateTime2(3), new Date(to.getTime() - espera)), LEER_REGISTRADOS),
      (await this.peticion(10_000)).input('desde', sql.DateTime2(3), from).input('hasta', sql.DateTime2(3), to)
        .query<{ despacho: number; unidad: string; placa: string; at: Date; pedidos: number; destino: DestinoPrevisto; resuelto: Date | null; faltan: number }>(PENDIENTES_AL_VOLVER),
    ]);
    return [...avisosDeEvidencia(registrados), ...pendientes.recordset.map((p): AvisoTrasbordo => ({
      kind: 'trasbordo-pendiente', key: String(p.despacho), unitId: p.unidad, plate: p.placa, at: p.at, orders: p.pedidos,
      to: p.destino === 'AGENCIA' ? 'la agencia' : 'el camión del cliente', status: p.faltan ? 'FALTA' : 'RESUELTO', resolvedAt: p.faltan ? null : p.resuelto,
    }))];
  }

  private async leer(parametros: (request: sql.Request) => sql.Request, consulta: string): Promise<Array<Trasbordo & { unitId: string }>> {
    const { recordsets } = await parametros(await this.peticion(15_000)).query(consulta);
    return armarTrasbordos(...recordsets as unknown as [FilaTrasbordo[], FilaPedido[], FilaFoto[]]);
  }

  /** Número, cliente y ruta para el historial. Si el ERP no responde se registra igual: el trasbordo ya ocurrió. */
  private async datos(ids: number[]): Promise<DatosPedido[]> {
    try {
      const { recordset } = await (await this.peticion(12_000)).query<DatosPedido>(datosErpQuery(ids));
      return ids.map((id) => recordset.find((fila) => fila.id === id) ?? { id });
    } catch (error) {
      this.logger.warn(`Trasbordo sin datos del ERP: ${error instanceof Error ? error.message : error}`);
      return ids.map((id) => ({ id }));
    }
  }

  private explicar(error: unknown): unknown {
    const numero = (error as { number?: number }).number ?? 0;
    if (ERRORES[numero]) return new ConflictException(ERRORES[numero]);
    if ([2601, 2627, 1205].includes(numero)) return new ConflictException('Otra persona cambió estos pedidos en el mismo momento. Actualice y vuelva a intentar.');
    return error;
  }

  private async peticion(espera: number, usuario?: string): Promise<sql.Request> {
    const request = sqlRequest(await this.database.pool, espera);
    return usuario === undefined ? request : request.input('usuario', sql.NVarChar(128), usuario.slice(0, 128));
  }
}
