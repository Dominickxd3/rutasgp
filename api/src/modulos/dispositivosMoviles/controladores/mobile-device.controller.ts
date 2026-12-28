import { BadRequestException, Body, Controller, Get, Header, Headers, Param, Post, Put, Query, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { ClientIp } from '../../../comun/http/client-ip';
import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { verifyMobileToken } from '../../../comun/autenticacion/mobile-token';
import { CambiosService } from '../../tiempoReal/tiempo-real.module';
import { MobileDeviceService } from '../servicios/mobile-device.service';
import { MobileEventsService } from '../servicios/mobile-events.service';
import { MobileTrackingService } from '../servicios/mobile-tracking.service';
import { parseDeviceId, parseDeviceIdentity, parseLocationStates, parseMobileEventBatch, parseVehicleAssignment } from '../validaciones/mobile-device.validation';
import { parseMobileDiagnostics } from '../validaciones/mobile-diagnostics.validation';
import { MobileDiagnosticsService } from '../servicios/mobile-diagnostics.service';
import { PhoneCompanionService } from '../servicios/phone-companion.service';
import { MobileDeliveriesService, parseDeliveries } from '../servicios/mobile-deliveries.service';

/** Lo que obliga al celular a volver a leer su configuración. */
const TEMAS_CELULAR = ['pedidos', 'puntos', 'celulares', 'geocercas', 'sedes'] as const;
/** Menos que el límite de IIS (120 s) y lo bastante largo para no gastar batería reconectando. */
const ESPERA_CELULAR_MS = 50_000;

@ApiTags('mobile')
@ApiSecurity('api-key')
@Controller('mobile')
export class MobileDeviceController {
  constructor(
    private readonly devices: MobileDeviceService,
    private readonly eventsService: MobileEventsService,
    private readonly tracking: MobileTrackingService,
    private readonly config: ConfigService,
    private readonly deliveriesService: MobileDeliveriesService,
    private readonly companions: PhoneCompanionService,
    private readonly diagnostics: MobileDiagnosticsService,
    private readonly cambios: CambiosService,
  ) {}

  /** Usuario del token móvil, comprobando que el celular sea el mismo del login. */
  private session(authorization: string | undefined, deviceId: string): string | null {
    const [scheme, token] = (authorization ?? '').split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) return null;
    const payload = verifyMobileToken(token.trim(), this.config.get<string>('auth.secret', ''));
    if (!payload) return null;
    if (payload.deviceId && payload.deviceId !== deviceId) {
      // 400 y no 401/403: la app cierra sesión ante 401/403.
      throw new BadRequestException('El celular no coincide con el de la sesión.');
    }
    return payload.sub;
  }

  @Get('device/config')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Camión asignado y geocercas para un celular GPSCamiones' })
  deviceConfig(
    @Query('deviceId') deviceId: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-device-model') model: string | undefined,
  ) {
    const id = parseDeviceId(deviceId);
    const username = this.session(authorization, id);
    const cleanModel = typeof model === 'string' && model.trim() ? model.trim().slice(0, 120) : null;
    return this.devices.config(id, username?.slice(0, 50) ?? null, cleanModel);
  }

  @Get('device/changes')
  @SkipThrottle()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Espera hasta que la web cambie los pedidos, el camión o las geocercas y responde al momento' })
  changes(
    @Query('deviceId') deviceId: string | undefined,
    @Query('since') since: string | undefined,
    @Headers('authorization') authorization: string | undefined,
  ) {
    if (!this.session(authorization, parseDeviceId(deviceId))) throw new UnauthorizedException('Inicie sesión.');
    return this.cambios.esperarTemas(TEMAS_CELULAR, typeof since === 'string' ? since.slice(0, 40) : undefined, ESPERA_CELULAR_MS);
  }

  @Post('events/batch')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recibir un lote idempotente de eventos de paradas y geocercas del celular' })
  events(@Body() body: unknown, @Headers('authorization') authorization: string | undefined) {
    const batch = parseMobileEventBatch(body);
    this.session(authorization, batch.deviceId);
    return this.eventsService.ingestEvents(batch);
  }

  @Post('deliveries/batch')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recibir las entregas guardadas por el celular' })
  deliveries(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    const session = this.requireDeviceSession(authorization);
    return this.deliveriesService.ingest(parseDeliveries(body, session.deviceId), session.sub);
  }

  @Post('device/location-states')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recibir cambios de estado observados por el celular' })
  locationStates(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    const session = this.requireDeviceSession(authorization);
    return this.eventsService.ingestLocationStates(parseLocationStates(body, session.deviceId));
  }

  @Post('device/diagnostics')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recibir el diagnóstico técnico del celular (batería, conexión, permisos, versión)' })
  saveDiagnostics(@Body() body: unknown, @Headers('authorization') authorization?: string) {
    const session = this.requireDeviceSession(authorization);
    return this.diagnostics.save(session.deviceId, parseMobileDiagnostics(body));
  }

  private requireDeviceSession(authorization?: string) {
    const [scheme, token] = (authorization ?? '').split(' ');
    const secret = this.config.get<string>('auth.secret', '');
    const session = scheme?.toLowerCase() === 'bearer' && token && secret
      ? verifyMobileToken(token.trim(), secret) : null;
    if (!session?.deviceId) throw new UnauthorizedException('Se requiere una sesión vinculada al celular.');
    return { deviceId: session.deviceId, sub: session.sub };
  }

  @Get('devices')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Celulares registrados y su camión asignado' })
  list() {
    return this.devices.list();
  }

  @Get('devices/:deviceId/activity')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Historial de asignaciones y avisos de un celular' })
  activity(@Param('deviceId') deviceId: string) {
    return this.diagnostics.activity(parseDeviceId(deviceId));
  }

  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Recorrido de los celulares, el de su camión asignado y la comparación' })
  live(
    @Query('from') fromValue?: string,
    @Query('to') toValue?: string,
    @Query('deviceId') deviceId?: string,
    @Query('vehicleId') vehicleValue?: string,
    @Query('roads') roads?: string,
  ) {
    // vehicleId: número = comparar con ese camión; "none" = solo el celular
    let compareVehicleId: number | null | undefined;
    if (vehicleValue !== undefined && vehicleValue !== '') {
      if (vehicleValue === 'none') compareVehicleId = null;
      else {
        compareVehicleId = Number(vehicleValue);
        if (!Number.isSafeInteger(compareVehicleId) || compareVehicleId < 1) {
          throw new BadRequestException('vehicleId debe ser un entero positivo o "none".');
        }
      }
    }
    const options = {
      deviceId: deviceId ? parseDeviceId(deviceId) : undefined,
      compareVehicleId,
      matchRoads: roads !== '0',
    };
    const { from, to } = this.period(fromValue, toValue);
    return this.tracking.live(from, to, options);
  }

  @Get('companions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Camión con el que viaja realmente cada celular' })
  companionList(@Query('from') fromValue?: string, @Query('to') toValue?: string) {
    const { from, to } = this.period(fromValue, toValue);
    return this.companions.list(from, to);
  }

  private period(fromValue?: string, toValue?: string): { from: Date; to: Date } {
    const to = toValue ? new Date(toValue) : new Date();
    // Por defecto: desde las 00:00 de hoy en Lima (UTC-5)
    const limaMidnight = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate(), 5));
    const from = fromValue
      ? new Date(fromValue)
      : limaMidnight.getTime() > to.getTime() ? new Date(limaMidnight.getTime() - 86_400_000) : limaMidnight;
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      throw new BadRequestException('Rango de fechas inválido.');
    }
    if (to.getTime() - from.getTime() > 3 * 86_400_000) {
      throw new BadRequestException('El rango máximo es de 3 días.');
    }
    return { from, to };
  }

  @Put('devices/:deviceId/vehicle')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Asignar o quitar el camión de un celular' })
  assign(@Param('deviceId') deviceId: string, @Body() body: unknown) {
    const { vehicleId, assignedBy } = parseVehicleAssignment(body);
    return this.devices.assignVehicle(parseDeviceId(deviceId), vehicleId, assignedBy);
  }

  @Put('devices/:deviceId/identity')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Registrar IMEI, IMEI 2 y número de serie de un celular (se anotan con *#06#)' })
  setIdentity(@Param('deviceId') deviceId: string, @Body() body: unknown) {
    return this.devices.setIdentity(parseDeviceId(deviceId), parseDeviceIdentity(body));
  }

  @Put('devices/:deviceId/status')
  @UseGuards(AdministradorGuard)
  setStatus(@Param('deviceId') deviceId: string, @Body('active') active: unknown,
    @ClientIp() ip: string | null, @Headers('x-usuario') user?: string) {
    if (typeof active !== 'boolean') throw new BadRequestException('active debe ser booleano.');
    return this.devices.setActive(parseDeviceId(deviceId), active, { usuario: user?.trim().slice(0, 150) || null, ip });
  }
}
