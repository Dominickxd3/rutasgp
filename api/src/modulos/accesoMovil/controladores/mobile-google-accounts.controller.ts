import { BadRequestException, Body, Controller, Get, Header, Param, Put } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { MobileGoogleAccountsService } from '../servicios/mobile-google-accounts.service';

/** Solo la web (x-api-key): la app móvil no tiene acceso a estas rutas. */
@ApiTags('mobile')
@ApiSecurity('api-key')
@Controller('mobile/google-accounts')
export class MobileGoogleAccountsController {
  constructor(private readonly cuentas: MobileGoogleAccountsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cuentas de Google que pidieron entrar a la app (pendientes primero)' })
  list() {
    return this.cuentas.list();
  }

  @Put(':id/status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Aprobar, rechazar o devolver a pendiente una cuenta de Google (y opcionalmente fijar su rol)' })
  setStatus(@Param('id') idValue: string, @Body() body: unknown) {
    const id = Number(idValue);
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('id no es válido.');
    const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const revisadoPor = typeof raw.reviewedBy === 'string' && raw.reviewedBy.trim() ? raw.reviewedBy.trim().slice(0, 50) : null;
    return this.cuentas.setEstado(id, raw.status, revisadoPor, raw.role);
  }
}
