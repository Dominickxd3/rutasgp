import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { ApiKeyGuard } from './comun/guardias/api-key.guard';
import { CollectionModule } from './modulos/recoleccionGps/collection.module';
import configuration from './configuracion/configuration';
import { DatabaseModule } from './baseDatos/database.module';
import { FleetModule } from './modulos/flota/fleet.module';
import { GeofencesModule } from './modulos/geocercas/geofences.module';
import { ChecklistModule } from './modulos/checklist/checklist.module';
import { MapsModule } from './modulos/mapas/maps.module';
import { PredictionsModule } from './modulos/aprendizajeAutomatico/predictions.module';
import { HealthController } from './modulos/salud/controladores/health.controller';
import { HistoryModule } from './modulos/historial/history.module';
import { TripsModule } from './modulos/recorridos/trips.module';
import { OrdersModule } from './modulos/pedidos/orders.module';
import { ConsumoMapasModule } from './modulos/consumoMapas/consumo-mapas.module';
import { PuntosEntregaModule } from './modulos/puntosEntrega/puntos-entrega.module';
import { ProgramacionDespachoModule } from './modulos/programacionDespacho/programacion-despacho.module';
import { TrasbordosModule } from './modulos/trasbordos/trasbordos.module';
import { WebAccessModule } from './modulos/accesoWeb/web-access.module';
import { MobileAuthModule } from './modulos/accesoMovil/mobile-auth.module';
import { MobilePositionModule } from './modulos/posicionesMoviles/mobile-position.module';
import { MobileDeviceModule } from './modulos/dispositivosMoviles/mobile-device.module';
import { ClientGeofencesModule } from './modulos/geocercasClientes/client-geofences.module';
import { NotificationsModule } from './modulos/notificaciones/notifications.module';
import { TiempoRealModule } from './modulos/tiempoReal/tiempo-real.module';
import { MapStylesModule } from './modulos/estilosMapa/map-styles.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
      envFilePath: process.env.NODE_ENV === 'production'
        ? ['.env.production.local', '.env.production', '.env.local', '.env']
        : ['.env.local', '.env'],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('throttle.ttlMs', 60_000),
            limit: config.get<number>('throttle.limit', 120),
          },
        ],
      }),
    }),
    DatabaseModule,
    FleetModule,
    CollectionModule,
    HistoryModule,
    GeofencesModule,
    TripsModule,
    OrdersModule,
    ProgramacionDespachoModule,
    TrasbordosModule,
    PuntosEntregaModule,
    ConsumoMapasModule,
    WebAccessModule,
    MobileAuthModule,
    MobilePositionModule,
    MobileDeviceModule,
    ChecklistModule,
    ClientGeofencesModule,
    MapStylesModule,
    MapsModule,
    NotificationsModule,
    PredictionsModule,
    TiempoRealModule,
  ],
  controllers: [HealthController],
  providers: [
    // El rate limit se evalúa antes de validar la clave.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: ApiKeyGuard },
  ],
})
export class AppModule {}
