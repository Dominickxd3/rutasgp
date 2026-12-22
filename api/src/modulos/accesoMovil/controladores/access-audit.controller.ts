import { BadRequestException, Controller, Get, Header, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { AdministradorGuard } from '../guardias/administrador.guard';
import { AccessAuditService } from '../servicios/access-audit.service';

/** Solo administradores con sesión en la web: la app móvil no tiene acceso a estas rutas. */
@ApiTags('mobile')
@ApiSecurity('api-key')
@UseGuards(AdministradorGuard)
@Controller('mobile/access-audit')
export class AccessAuditController {
  constructor(private readonly auditoria: AccessAuditService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Historial de accesos a la app: solicitudes, decisiones e ingresos' })
  list(@Query('before') before?: string) {
    const id = before === undefined ? null : Number(before);
    if (id !== null && (!Number.isSafeInteger(id) || id < 1)) throw new BadRequestException('before no es válido.');
    return this.auditoria.list(id);
  }

  @Get(':id/history')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Todos los movimientos de la cuenta (o el celular) de un evento' })
  history(@Param('id') value: string) {
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id < 1) throw new BadRequestException('id no es válido.');
    return this.auditoria.history(id);
  }
}
