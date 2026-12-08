import { BadRequestException, Body, ConflictException, Controller, Get, Header, Headers, Post, Query, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../database/database.service';
import { sqlRequest } from '../database/sql-request';
import { orderRange } from './orders.validation';

@Controller('orders/dispatch')
export class DispatchController {
  constructor(private readonly database: DatabaseService, private readonly config: ConfigService) {}

  private operator(authorization?: string): string {
    const match = /^Basic ([A-Za-z0-9+/=]{1,1024})$/i.exec(authorization ?? '');
    const decoded = match ? Buffer.from(match[1], 'base64').toString('utf8') : '';
    const separator = decoded.indexOf(':');
    const user = separator > 0 ? decoded.slice(0, separator) : '';
    const password = separator > 0 ? decoded.slice(separator + 1) : '';
    let operators: Record<string, string>;
    try {
      operators = JSON.parse(this.config.get<string>('DISPATCH_OPERATORS') ?? '{}');
    } catch {
      throw new ServiceUnavailableException('Configuración de despacho inválida.');
    }
    const digest = operators && typeof operators === 'object' && Object.hasOwn(operators, user) ? operators[user] : '';
    if (!/^[a-zA-Z0-9._-]{1,64}$/.test(user) || !password || typeof digest !== 'string' ||
        !/^[0-9a-f]{64}$/i.test(digest) ||
        !timingSafeEqual(createHash('sha256').update(password).digest(), Buffer.from(digest, 'hex'))) {
      throw new UnauthorizedException('Credenciales de despacho inválidas.');
    }
    return user;
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Headers('authorization') authorization: string | undefined, @Query('date') date?: string) {
    this.operator(authorization);
    const period = orderRange(date, date);
    const request = sqlRequest(await this.database.pool, 30_000)
      .input('Desde', sql.Date, new Date(date! + 'T00:00:00Z'))
      .input('HastaExclusiva', sql.Date, new Date(Date.UTC(
        Number(period.until.slice(0, 4)), Number(period.until.slice(4, 6)) - 1, Number(period.until.slice(6, 8)))));
    const result = await request.query(
      'EXEC dbo.sp_ConsultarDespachoCamara @Desde, @HastaExclusiva; ' +
      'SELECT id_vehiculo,placa,activo,pedidos_a_bordo FROM dbo.vDistribucion_CargaPorVehiculo WHERE activo=1 OR pedidos_a_bordo>0 ORDER BY placa; ' +
      'SELECT id_pedido_erp,numero,placa_anterior,fecha_deteccion_utc,notificacion FROM dbo.vDistribucion_PedidosAnulados ' +
      "WHERE fecha_pedido=CONVERT(char(8),@Desde,112) OR (id_vehiculo_anterior IS NOT NULL AND fecha_deteccion_utc>=DATEADD(hour,5,CONVERT(datetime2,@Desde)) " +
      "AND fecha_deteccion_utc<DATEADD(hour,5,CONVERT(datetime2,@HastaExclusiva))) ORDER BY fecha_deteccion_utc DESC;");
    const [orders, vehicles, cancelled] = result.recordsets as unknown as [unknown[], unknown[], unknown[]];
    return { orders, vehicles, cancelled };
  }

  @Post('load')
  @Header('Cache-Control', 'no-store')
  async load(@Headers('authorization') authorization: string | undefined,
    @Body() body?: { orders?: unknown; vehicle?: unknown; previousVehicle?: unknown }) {
    const operator = this.operator(authorization);
    const id = (value: unknown): value is number =>
      typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2147483647;
    const orders = body?.orders;
    const vehicle = body?.vehicle;
    const previous = body?.previousVehicle ?? null;
    if (!Array.isArray(orders) || !orders.length || orders.length > 100 ||
        !orders.every(id) || new Set(orders).size !== orders.length ||
        (vehicle !== null && !id(vehicle)) || (previous !== null && !id(previous)) ||
        (vehicle === null && previous === null)) {
      throw new BadRequestException('Seleccione hasta 100 pedidos y el vehículo correspondiente.');
    }
    try {
      const result = await sqlRequest(await this.database.pool, 30_000)
        .input('Pedidos', sql.Xml, '<pedidos>' + orders.map(value => '<id>' + value + '</id>').join('') + '</pedidos>')
        .input('Vehiculo', sql.Int, vehicle)
        .input('VehiculoAnterior', sql.Int, previous)
        .input('Usuario', sql.NVarChar(128), operator)
        .input('SoloValidar', sql.Bit, false)
        .execute('dbo.sp_RegistrarCargaPedidos');
      return result.recordset;
    } catch (error) {
      const number = (error as { number?: number }).number;
      if (number && number >= 50922 && number <= 50927) {
        throw new ConflictException('La selección ya no es válida. Actualice y revise el peso o el camión asignado.');
      }
      throw error;
    }
  }
}
