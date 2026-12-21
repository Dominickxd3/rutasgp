import { BadRequestException, Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { NotificationsService } from '../servicios/notifications.service';

const MAX_RANGE_MS = 3 * 86_400_000;

@ApiTags('notifications')
@ApiSecurity('api-key')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Historial de salidas, retornos y cortes de señal de los camiones (solo lectura)' })
  list(@Query('from') from?: string, @Query('to') to?: string) {
    const start = Date.parse(from ?? '');
    const end = Math.min(to ? Date.parse(to) : Date.now(), Date.now());
    if (!(start < end) || end - start > MAX_RANGE_MS) {
      throw new BadRequestException('Indica un rango de hasta 3 días.');
    }
    return this.notifications.list(new Date(start), new Date(end));
  }
}
