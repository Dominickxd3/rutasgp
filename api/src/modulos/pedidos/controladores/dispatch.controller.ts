import { BadRequestException, Body, ConflictException, Controller, Get, Header, Post, Query } from '@nestjs/common';
import sql from 'mssql/msnodesqlv8';
import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { OrdenCamionService } from '../../programacionDespacho/servicios/orden-camion.service';
import { enErp } from '../consultas/erp-remoto';
import { DiasDespachoService } from '../servicios/dias-despacho.service';
import { hoyEnLima } from '../utilidades/dias-despacho';
import { orderRange } from '../validaciones/orders.validation';

@Controller('orders/dispatch')
export class DispatchController {
  constructor(private readonly database: DatabaseService, private readonly ordenes: OrdenCamionService,
    private readonly dias: DiasDespachoService) {}

  @Get('days')
  @Header('Cache-Control', 'no-store')
  days(@Query('from') from?: string, @Query('to') to?: string) {
    return this.dias.leer(orderRange(from, to));
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async list(@Query('date') date?: string) {
    const period = orderRange(date, date);
    const request = sqlRequest(await this.database.pool, 30_000)
      .input('Desde', sql.Date, new Date(date! + 'T00:00:00Z'))
      .input('HastaExclusiva', sql.Date, new Date(Date.UTC(
        Number(period.until.slice(0, 4)), Number(period.until.slice(4, 6)) - 1, Number(period.until.slice(6, 8)))));
    // Desde hoy también salen los que faltan pesar, para planificar; de días pasados, solo lo pesado
    request.input('SoloListos', sql.Bit, date! < hoyEnLima());
    const unweighedReady = await this.dias.permiteSinPeso();
    const result = await request.query(
      'EXEC dbo.sp_ConsultarDespachoCamara @Desde, @HastaExclusiva, @SoloListos=@SoloListos; ' +
      'SELECT id_vehiculo,placa,activo,pedidos_a_bordo FROM dbo.vDistribucion_CargaPorVehiculo WHERE activo=1 OR pedidos_a_bordo>0 ORDER BY placa; ' +
      'SELECT id_pedido_erp,numero,placa_anterior,fecha_deteccion_utc,notificacion FROM dbo.vDistribucion_PedidosAnulados ' +
      "WHERE fecha_pedido=CONVERT(char(8),@Desde,112) OR (id_vehiculo_anterior IS NOT NULL AND fecha_deteccion_utc>=DATEADD(hour,5,CONVERT(datetime2,@Desde)) " +
      "AND fecha_deteccion_utc<DATEADD(hour,5,CONVERT(datetime2,@HastaExclusiva))) ORDER BY fecha_deteccion_utc DESC;");
    const [orders, vehicles, cancelled] = result.recordsets as unknown as [
      { id_pedido: number; ruta_entrega?: string | null; ruta_cliente?: string | null }[], unknown[], unknown[],
    ];
    if (!orders.length) return { orders, vehicles, cancelled, unweighedReady };

    // orderRange validates the calendar date and returns digits only.
    const remote = [
      'WITH pedidos AS (' +
        'SELECT id_pvt,id_analit FROM dbGP_2024_GP.dbo.FA001020 ' +
        "WHERE emp_codigo='003' AND pvt_fecreg='" + period.from + "' AND st_anulado='0'" +
      '), items AS (' +
        // Unidades pesadas: es lo que sube al camión. Si aún no se pesa, las pedidas
        "SELECT p.id_pvt,RTRIM(COALESCE(NULLIF(RTRIM(m.pro_abrevi),''),m.pro_descri)) AS nombre,SUM(w.unidades) AS unidades,SUM(d.pvt_unidad) AS pedidas " +
        'FROM pedidos p JOIN dbGP_2024_GP.dbo.FA001021 d ON d.id_pvt=p.id_pvt ' +
        'JOIN dbGP_2024_GP.dbo.MA001110 m ON m.id_producto=d.id_producto ' +
        'OUTER APPLY (SELECT SUM(x.Pro_Unid) AS unidades FROM dbGP_2024_GP.dbo.FA001022 x WHERE x.id_pvtdet=d.id_pvtdet) w ' +
        "GROUP BY p.id_pvt,RTRIM(COALESCE(NULLIF(RTRIM(m.pro_abrevi),''),m.pro_descri))" +
      '), productos AS (' +
        "SELECT id_pvt,LEFT(STRING_AGG(CONVERT(nvarchar(max),nombre+CASE WHEN unidades>0 THEN N' ('+FORMAT(unidades,'0.##')+N' und.)' WHEN pedidas>0 THEN N' ('+FORMAT(pedidas,'0.##')+N' und. pedidas)' ELSE N'' END),N' · '),500) " +
        'AS productos FROM items GROUP BY id_pvt' +
      ') SELECT p.id_pvt,RTRIM(c.Ana_Descri) cliente_nombre,prod.productos FROM pedidos p ' +
      'LEFT JOIN dbGP_2024_GP.dbo.MA001090 c ON c.Id_Analit=p.id_analit ' +
      'LEFT JOIN productos prod ON prod.id_pvt=p.id_pvt',
      "SELECT RTRIM(tab_grupo) grupo,RTRIM(tab_codigo) codigo,MAX(RTRIM(tab_descri)) nombre " +
      "FROM dbGP_2024_GP.dbo.MA001160 WHERE tab_grupo IN ('025','028','094') GROUP BY tab_grupo,tab_codigo",
    ];
    const lookup = await sqlRequest(await this.database.pool, 30_000).query(
      remote.map(statement =>
        `SELECT * FROM ${enErp(statement)};`).join(' '),
    );
    const [details, catalog] = lookup.recordsets as unknown as [
      { id_pvt: number; cliente_nombre: string | null; productos: string | null }[],
      { grupo: string; codigo: string; nombre: string | null }[],
    ];
    const byOrder = new Map(details.map(detail => [detail.id_pvt, detail]));
    const names = new Map(catalog.map(item => [item.grupo + ':' + item.codigo, item.nombre]));
    return { orders: orders.map(order => {
      const row = order as typeof order & { supervisor?: string | null; grupo_cliente?: string | null; estado_erp?: string | null; tiene_peso?: boolean };
      const detail = byOrder.get(order.id_pedido);
      const route = order.ruta_entrega?.startsWith('094') ? order.ruta_entrega.slice(3).trim() : order.ruta_cliente?.trim();
      return { ...order, puede_cargar: row.estado_erp === '0' && (!!row.tiene_peso || unweighedReady), cliente_nombre: detail?.cliente_nombre, productos: detail?.productos,
        supervisor_nombre: names.get('025:' + row.supervisor?.trim()),
        grupo_nombre: names.get('028:' + row.grupo_cliente?.trim()), ruta_nombre: names.get('094:' + route) };
    }), vehicles, cancelled, unweighedReady };
  }

  @Post('load')
  @Header('Cache-Control', 'no-store')
  async load(@Body() body?: { orders?: unknown; vehicle?: unknown; previousVehicle?: unknown; date?: unknown }) {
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
    await this.ordenes.exigirAbierto(body?.date, vehicle, orders);
    const unweighedReady = await this.dias.permiteSinPeso();
    try {
      const request = sqlRequest(await this.database.pool, 30_000)
        .input('Pedidos', sql.Xml, '<pedidos>' + orders.map(value => '<id>' + value + '</id>').join('') + '</pedidos>')
        .input('Vehiculo', sql.Int, vehicle)
        .input('VehiculoAnterior', sql.Int, previous)
        .input('Usuario', sql.NVarChar(128), 'web-despacho')
        .input('SoloValidar', sql.Bit, false);
      if (unweighedReady) request.input('PermitirSinPeso', sql.Bit, true);
      const result = await request.execute('dbo.sp_RegistrarCargaPedidos');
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
