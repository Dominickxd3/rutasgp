import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import type { PersonaDespacho } from '../tipos/programacion.types';

/** Choferes y auxiliares activos de Distribución, tomados del registro de personal. Nunca entrega el DNI. */
@Injectable()
export class PersonalDespachoService {
  private readonly logger = new Logger(PersonalDespachoService.name);

  constructor(private readonly database: DatabaseService) {}

  async listar(): Promise<PersonaDespacho[]> {
    try {
      const { recordset } = await sqlRequest(await this.database.pool, 5_000).query<{ id: number; nombre: string; cargo: string }>(`
        SELECT id, cargo, LTRIM(RTRIM(ISNULL(nombres, ''))) + ' ' + LTRIM(RTRIM(ISNULL(apellido_paterno, ''))) + ' '
          + LTRIM(RTRIM(ISNULL(apellido_materno, ''))) AS nombre
        FROM BoletaRRHH.dbo.trabajadores
        WHERE activo = 1 AND area = N'COM DISTRIBUCION - 2020' AND (cargo LIKE N'Conductor%' OR cargo LIKE N'Auxiliar%')`);
      return recordset
        .map(({ id, nombre, cargo }) => ({
          id, name: nombre.replace(/\s+/g, ' ').trim(), role: /^conductor/i.test(cargo.trim()) ? 'chofer' as const : 'auxiliar' as const,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    } catch (error) {
      this.logger.error(`No se pudo consultar el personal: ${error instanceof Error ? error.message : 'error desconocido'}`);
      throw new ServiceUnavailableException('No se pudo consultar el personal. Inténtalo de nuevo.');
    }
  }
}
