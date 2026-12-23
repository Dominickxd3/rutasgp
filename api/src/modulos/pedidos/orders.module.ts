import { Module } from '@nestjs/common';
import { DispatchController } from './controladores/dispatch.controller';
import { OrdersController } from './controladores/orders.controller';
import { OrdersService } from './servicios/orders.service';
import { OrdersLiveService } from './servicios/orders-live.service';
import { ShipmentService } from './servicios/shipment.service';
import { OrderLinksService } from './servicios/order-links.service';
import { OrderLinksController } from './controladores/order-links.controller';
import { DiasDespachoService } from './servicios/dias-despacho.service';
import { AnuladosErpService } from './servicios/anulados-erp.service';
import { ShipmentDriversService } from './servicios/shipment-drivers.service';

import { ProgramacionDespachoModule } from '../programacionDespacho/programacion-despacho.module';

@Module({ imports: [ProgramacionDespachoModule], controllers: [OrdersController, OrderLinksController, DispatchController],
  providers: [OrdersService, OrdersLiveService, ShipmentService, OrderLinksService, ShipmentDriversService, AnuladosErpService, DiasDespachoService] })
export class OrdersModule {}
