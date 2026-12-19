import { BadRequestException, Controller, Delete, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';

import { AccountDeviceLinkService } from '../servicios/account-device-link.service';

/** Solo la web (x-api-key): qué cuenta está registrada en qué celular, y liberarla. */
@ApiTags('mobile')
@ApiSecurity('api-key')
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
  release(@Query('account') account: string | undefined) {
    if (typeof account !== 'string' || !account.trim() || account.length > 150) {
      throw new BadRequestException('account no es válido.');
    }
    return this.vinculos.liberar(account);
  }
}
