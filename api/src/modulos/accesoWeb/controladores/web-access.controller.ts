import { Body, Controller, Get, Header, Headers, HttpCode, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { ClientIp } from '../../../comun/http/client-ip';
import { Public } from '../../../comun/decoradores/public.decorator';
import { WebAccessService } from '../servicios/web-access.service';
import { parseGoogleLogin, parseMotivo, parsePuntoOpcional, parseUbicacion, parseUbicacionDeIngreso, parseWebLogin } from '../validaciones/web-access.validation';

interface CookieReply {
  header(name: string, value: string): unknown;
}

@ApiTags('acceso')
@Public()
@Controller('acceso')
export class WebAccessController {
  constructor(private readonly access: WebAccessService) {}

  @Post('login')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Iniciar sesión en la web con el usuario del ERP' })
  async login(@Body() body: unknown, @ClientIp() ip: string | null, @Res({ passthrough: true }) reply: CookieReply) {
    const { user, cookie } = await this.access.login(parseWebLogin(body), parseUbicacionDeIngreso(body), ip);
    reply.header('Set-Cookie', cookie);
    return { user };
  }

  @Post('google')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Iniciar sesión en la web con una cuenta de Google aprobada para la web' })
  async google(@Body() body: unknown, @ClientIp() ip: string | null, @Res({ passthrough: true }) reply: CookieReply) {
    const { user, cookie } = await this.access.loginGoogle(parseGoogleLogin(body), parseUbicacionDeIngreso(body), ip);
    reply.header('Set-Cookie', cookie);
    return { user };
  }

  /** Sin sesión responde `user: null`, no un error: es lo normal al abrir la web. */
  @Get('sesion')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Usuario con sesión abierta en la web' })
  async session(@Headers('cookie') cookie: string | undefined) {
    return { user: await this.access.current(cookie), options: this.access.options() };
  }

  @Post('ubicacion')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Punto desde el que la persona acaba de ingresar, si lo permitió en su navegador' })
  async location(@Body() body: unknown, @Headers('cookie') cookie: string | undefined) {
    const motivo = parseMotivo(body);
    return { saved: motivo ? await this.access.saveNoLocation(cookie, motivo) : await this.access.saveLocation(cookie, parseUbicacion(body)) };
  }

  @Post('salir')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Cerrar la sesión de la web' })
  async logout(@Body() body: unknown, @Headers('cookie') cookie: string | undefined, @ClientIp() ip: string | null, @Res({ passthrough: true }) reply: CookieReply) {
    await this.access.recordLogout(cookie, ip, parsePuntoOpcional(body), parseMotivo(body));
    reply.header('Set-Cookie', this.access.logoutCookie());
    return { success: true };
  }
}
