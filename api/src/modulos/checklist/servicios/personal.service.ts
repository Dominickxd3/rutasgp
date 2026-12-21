import {
  BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sql from 'mssql/msnodesqlv8';

import { DatabaseService } from '../../../baseDatos/database.service';
import { sqlRequest } from '../../../baseDatos/sql-request';
import { leerDni, LimiteConsultas, personaAutorizada, type FilaTrabajador, type PersonaChecklist } from '../utilidades/personal';
import { sesionCelular } from '../utilidades/sesion';

@Injectable()
export class PersonalService {
  private readonly logger = new Logger(PersonalService.name);
  private readonly limite = new LimiteConsultas();

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  async identificar(body: unknown, authorization?: string): Promise<{ persona: PersonaChecklist | null }> {
    const session = sesionCelular(authorization, this.config.get<string>('auth.secret', ''));

    const dni = leerDni(body);
    if (!dni) throw new BadRequestException('El DNI debe tener 8 dígitos.');
    if (!this.limite.permitir(session.deviceId)) {
      throw new HttpException('Demasiadas consultas. Espera 10 minutos.', HttpStatus.TOO_MANY_REQUESTS);
    }
    // Misma respuesta si no existe, está cesado o es de otra área: no revela datos de RRHH.
    return { persona: personaAutorizada(await this.consultar(dni)) };
  }

  /** BoletaRRHH está en el mismo SQL Server; el usuario de la API solo necesita leer estas columnas. */
  protected async consultar(dni: string): Promise<readonly FilaTrabajador[]> {
    try {
      const result = await sqlRequest(await this.database.pool, 5_000)
        .input('dni', sql.VarChar(8), dni)
        .query<FilaTrabajador>(`
          SELECT TOP (2) dni, nombres, apellido_paterno, apellido_materno, cargo, area
          FROM BoletaRRHH.dbo.trabajadores
          WHERE dni = @dni AND activo = 1`);
      return result.recordset;
    } catch (error) {
      // Sin el DNI en el registro.
      this.logger.error(`No se pudo consultar el personal: ${error instanceof Error ? error.message : 'error desconocido'}`);
      throw new ServiceUnavailableException('No se pudo consultar el personal. Inténtalo de nuevo.');
    }
  }
}
