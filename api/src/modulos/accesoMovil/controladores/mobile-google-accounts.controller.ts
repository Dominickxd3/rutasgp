import { BadRequestException, Body, Controller, Get, Header, Headers, Param, Put, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { ClientIp } from '../../../comun/http/client-ip';
import { AdministradorGuard } from '../guardias/administrador.guard';
import { MobileGoogleAccountsService } from '../servicios/mobile-google-accounts.service';

/** Solo administradores con sesión en la web: la app móvil no tiene acceso a estas rutas. */
@ApiTags('mobile')
@ApiSecurity('api-key')
@UseGuards(AdministradorGuard)
@Controller('mobile/google-accounts')
export class MobileGoogleAccountsController {
  constructor(private readonly cuentas: MobileGoogleAccountsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cuentas de Google que pidieron entrar a la app o a la web (pendientes primero)' })
  list() {
    return this.cuentas.list();
  }

  @Put(':id/status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Aprobar, rechazar o devolver a pendiente una cuenta de Google (y opcionalmente fijar su rol en la app y su permiso en la web)' })
  setStatus(@Param('id') idValue: string, @Body() body: unknown, @ClientIp() ip: string | null, @Headers('x-usuario') user?: string) {
    const id = Number(idValue);
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('id no es válido.');
    const raw = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    // El autor sale de la sesión (lo pone el guard), nunca de lo que envíe la página
    const autor = { usuario: user?.trim().slice(0, 150) || null, ip };
    return this.cuentas.setEstado(id, raw.status, autor, raw.role, raw.webAccess);
  }
}
