import { BadRequestException, Controller, Delete, Get, Header, Headers, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { ClientIp } from '../../../comun/http/client-ip';
import { AdministradorGuard } from '../guardias/administrador.guard';
import { AccountDeviceLinkService } from '../servicios/account-device-link.service';

/** Solo administradores con sesión en la web: qué cuenta está registrada en qué celular, y liberarla. */
@ApiTags('mobile')
@ApiSecurity('api-key')
@UseGuards(AdministradorGuard)
@Controller('mobile/account-links')
export class AccountDeviceLinksController {
  constructor(private readonly vinculos: AccountDeviceLinkService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cuentas vinculadas a un celular (una cuenta solo entra desde su celular)' })
  list() {
    return this.vinculos.list();
  }

  // La cuenta va en la consulta (?account=) porque puede ser un correo con puntos y @.
  @Delete()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Liberar una cuenta para que pueda entrar desde otro celular' })
  release(@Query('account') account: string | undefined, @ClientIp() ip: string | null, @Headers('x-usuario') user?: string) {
    if (typeof account !== 'string' || !account.trim() || account.length > 150) {
      throw new BadRequestException('account no es válido.');
    }
    return this.vinculos.liberar(account, { usuario: user?.trim().slice(0, 150) || null, ip });
  }
}
