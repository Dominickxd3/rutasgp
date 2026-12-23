import { BadRequestException, ConflictException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import {
  CONFIRMAR_ORDEN, guardarSalida, leerHistorial, LEER_MOVIMIENTOS, leerOrden, QUITAR_SALIDA, TABLAS_LISTAS,
} from '../consultas/programacion.queries';
import type { NuevaSalida, Persona, Programacion, ViajeProgramado } from '../tipos/programacion.types';
import { movimientosDelViaje, type Movimiento } from '../utilidades/viajes';
import { PersonalDespachoService } from './personal-despacho.service';

interface FilaOrden { anio: number; correlativo: number; estado: 'BORRADOR' | 'CONFIRMADA'; creada_por: string; confirmada_por: string | null }
interface FilaSalida {
  id_salida: number; id_vehiculo: number; placa: string; hora: string; retorno: string | null; id_chofer: number; chofer: string; id_auxiliar: number | null; auxiliar: string | null;
}
interface FilaViaje { fecha: string; hora: string; retorno: string | null; chofer: string; auxiliar: string | null }

@Injectable()
export class ProgramacionService {
  constructor(private readonly database: DatabaseService, private readonly personal: PersonalDespachoService) {}

  async leer(date: string): Promise<Programacion> {
    const [{ ready, returnReady, tripsReady }, reales] = await Promise.all([
      this.listas(),
      (await this.peticion(date)).query<{ id_vehiculo: number; tipo: 'SALIDA' | 'ENTRADA'; at: Date }>(LEER_MOVIMIENTOS),
    ]);
    const deTipo = (buscado: 'SALIDA' | 'ENTRADA') => reales.recordset.filter(({ tipo }) => tipo === buscado)
      .map(({ id_vehiculo, at }) => ({ vehicleId: id_vehiculo, at: at.toISOString() }));
    const exits = deTipo('SALIDA');
    const entries = deTipo('ENTRADA');
    if (!ready) return { ready, returnReady, tripsReady, order: null, departures: [], exits, entries };

    const result = await (await this.peticion(date)).query(leerOrden(returnReady));
    const [[orden], salidas] = result.recordsets as unknown as [FilaOrden[], FilaSalida[]];
    return {
      ready, returnReady, tripsReady, exits, entries,
      order: orden ? {
        number: `OD-${orden.anio}-${String(orden.correlativo).padStart(4, '0')}`,
        status: orden.estado, createdBy: orden.creada_por, confirmedBy: orden.confirmada_por,
      } : null,
      departures: salidas.map((salida) => ({
        id: salida.id_salida, vehicleId: salida.id_vehiculo, plate: salida.placa, time: salida.hora, returnTime: salida.retorno,
        driver: { id: salida.id_chofer, name: salida.chofer },
        assistant: salida.id_auxiliar === null ? null : { id: salida.id_auxiliar, name: salida.auxiliar ?? '' },
      })),
    };
  }

  async historial(vehicleId: number): Promise<ViajeProgramado[]> {
    const { ready, returnReady } = await this.listas();
    if (!ready) return [];
    const result = await sqlRequest(await this.database.pool, 15_000).input('vehiculo', sql.Int, vehicleId).query(leerHistorial(returnReady));
    const [viajes, movimientos] = result.recordsets as unknown as [FilaViaje[], Movimiento[]];
    return viajes.map(({ fecha, hora, retorno, chofer, auxiliar }) => ({
      date: fecha, time: hora, returnTime: retorno, driver: chofer, assistant: auxiliar, ...movimientosDelViaje(fecha, movimientos),
    }));
  }

  async guardar(salida: NuevaSalida, usuario: string): Promise<void> {
    const { returnReady } = await this.exigirTablas();
    if (salida.returnTime !== null && !returnReady) throw new ServiceUnavailableException('La hora de retorno todavía no está activada en la base.');
    const personas = await this.personal.listar();
    const chofer = personas.find(({ id, role }) => id === salida.driverId && role === 'chofer');
    if (!chofer) throw new BadRequestException('El chofer elegido ya no figura como conductor activo.');
    const auxiliar: Persona | undefined = personas.find(({ id, role }) => id === salida.assistantId && role === 'auxiliar');
    if (salida.assistantId !== null && !auxiliar) throw new BadRequestException('El auxiliar elegido ya no figura como activo.');
    try {
      await (await this.peticion(salida.date, usuario))
        .input('vehiculo', sql.Int, salida.vehicleId).input('salida', sql.Int, salida.departureId).input('hora', sql.VarChar(5), salida.time)
        .input('retorno', sql.VarChar(5), salida.returnTime)
        .input('idChofer', sql.Int, chofer.id).input('chofer', sql.NVarChar(200), chofer.name)
        .input('idAuxiliar', sql.Int, auxiliar?.id ?? null).input('auxiliar', sql.NVarChar(200), auxiliar?.name ?? null)
        .query(guardarSalida(returnReady));
    } catch (error) {
      const number = (error as { number?: number }).number;
      if (number === 50941) throw new ConflictException('El camión elegido no está activo.');
      if (number === 50942) throw new ConflictException('Otra persona ya cambió este viaje. Revise y vuelva a intentar.');
      // El camión ya tiene esa salida, o dos personas guardaron en el mismo instante
      if (number === 2601 || number === 2627 || number === 1205) {
        throw new ConflictException('Ese camión ya tiene un viaje programado a esa hora. Revise y vuelva a intentar.');
      }
      throw error;
    }
  }

  async quitar(date: string, vehicleId: number, departureId: number | null, usuario: string): Promise<void> {
    await this.exigirTablas();
    const { rowsAffected } = await (await this.peticion(date, usuario))
      .input('vehiculo', sql.Int, vehicleId).input('salida', sql.Int, departureId).query(QUITAR_SALIDA);
    if (!rowsAffected[0]) throw new ConflictException('Ese viaje ya no estaba programado.');
  }

  async confirmar(date: string, usuario: string): Promise<void> {
    await this.exigirTablas();
    const { rowsAffected } = await (await this.peticion(date, usuario)).query(CONFIRMAR_ORDEN);
    if (!rowsAffected[0]) throw new ConflictException('La orden ya estaba confirmada o no tiene camiones programados.');
  }

  private async peticion(date: string, usuario?: string): Promise<sql.Request> {
    const request = sqlRequest(await this.database.pool, 15_000).input('fecha', sql.Date, new Date(`${date}T00:00:00Z`));
    return usuario === undefined ? request : request.input('usuario', sql.NVarChar(128), usuario.slice(0, 128));
  }

  private async listas(): Promise<Pick<Programacion, 'ready' | 'returnReady' | 'tripsReady'>> {
    const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ listas: number; retorno: number; viajes: number }>(TABLAS_LISTAS);
    return { ready: recordset[0]?.listas === 1, returnReady: recordset[0]?.retorno === 1, tripsReady: recordset[0]?.viajes === 1 };
  }

  private async exigirTablas() {
    const estado = await this.listas();
    if (!estado.ready) throw new ServiceUnavailableException('Las órdenes de despacho todavía no están activadas en la base.');
    return estado;
  }
}
