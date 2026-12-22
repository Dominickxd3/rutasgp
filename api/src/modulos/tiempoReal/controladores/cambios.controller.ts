import { Controller, Get, Header, Headers, Query, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';

import { readWebSession } from '../../../comun/autenticacion/web-session';
import { ClientIp } from '../../../comun/http/client-ip';
import { AdministradorGuard } from '../../accesoMovil/guardias/administrador.guard';
import { CambiosService } from '../servicios/cambios.service';
import { ConectadosService } from '../servicios/conectados.service';
import { PresenciaService } from '../servicios/presencia.service';
import { leerPestana } from '../utilidades/tema-de-ruta';

/** Menos que el límite de espera de IIS y del balanceador (120 s). */
const ESPERA_MS = 20_000;

@ApiTags('tiempo-real')
@ApiSecurity('api-key')
@SkipThrottle()
@Controller('cambios')
export class CambiosController {
  constructor(
    private readonly cambios: CambiosService,
    private readonly conectados: ConectadosService,
    private readonly presencia: PresenciaService,
    private readonly config: ConfigService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Espera los cambios que hacen las demás personas y responde en cuanto hay uno' })
  esperar(@ClientIp() ip: string | null, @Query('desde') desde?: string, @Headers('x-pestana') pestana?: string, @Headers('cookie') cookie?: string) {
    const sesion = readWebSession(cookie, this.config.get<string>('auth.secret', ''));
    const id = leerPestana(pestana);
    if (sesion && id && this.conectados.visto(id, sesion.username, sesion.name)) {
      this.cambios.publicar({ tema: 'accesos', usuario: null, pestana: id });
      void this.presencia.volvio(sesion.username, ip);
    }
    return this.cambios.esperar(desde?.slice(0, 40), ESPERA_MS);
  }

  @Get('conectados')
  @UseGuards(AdministradorGuard)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Personas con la web abierta en este momento' })
  quienes() {
    return this.conectados.lista();
  }
}
