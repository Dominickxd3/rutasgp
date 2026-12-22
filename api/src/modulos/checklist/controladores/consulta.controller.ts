import { Controller, Get, Header, Param, Query, StreamableFile, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { AdministradorGuard } from '../../accesoMovil/mobile-auth.module';
import { ConsultaService } from '../servicios/consulta.service';

/** Consulta desde la web. Solo lectura y solo administradores: incluye DNI, firmas y fotos. */
@ApiTags('checklists')
@UseGuards(AdministradorGuard)
@Controller('checklists')
export class ConsultaController {
  constructor(private readonly consulta: ConsultaService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Checklists de un rango de jornadas (opcional: de una placa) y la flota activa' })
  listar(@Query('from') from?: string, @Query('to') to?: string, @Query('plate') plate?: string) {
    return this.consulta.listar(from, to, plate);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Un checklist con sus controles, fotos y firma' })
  detalle(@Param('id') id: string) {
    return this.consulta.detalle(id);
  }

  @Get(':id/pdf')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'La hoja del checklist en PDF' })
  async pdf(@Param('id') id: string) {
    const { name, content } = await this.consulta.pdf(id);
    return new StreamableFile(content, {
      type: 'application/pdf', disposition: `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    });
  }

  /** Un checklist trae decenas de fotos, una por petición. */
  @Get(':id/photos/:photo')
  @Throttle({ default: { limit: 900, ttl: 60_000 } })
  @Header('Cache-Control', 'private, max-age=3600')
  @ApiOperation({ summary: 'Una fotografía del checklist' })
  async foto(@Param('id') id: string, @Param('photo') photo: string) {
    return new StreamableFile(await this.consulta.foto(id, photo), { type: 'image/jpeg' });
  }
}
