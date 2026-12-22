import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { AccessAuditService } from '../../accesoMovil/mobile-auth.module';
import { CambiosService } from './cambios.service';
import { ConectadosService } from './conectados.service';

const REVISION_MS = 60_000;

/** Anota en Auditoría cuándo alguien deja la web sin cerrar sesión y cuándo vuelve con la misma sesión. */
@Injectable()
export class PresenciaService implements OnModuleInit, OnModuleDestroy {
  private reloj?: NodeJS.Timeout;

  constructor(
    private readonly conectados: ConectadosService,
    private readonly auditoria: AccessAuditService,
    private readonly cambios: CambiosService,
  ) {}

  onModuleInit(): void {
    this.reloj = setInterval(() => void this.revisar(), REVISION_MS);
    this.reloj.unref();
  }

  onModuleDestroy(): void { clearInterval(this.reloj); }

  /** Abrió la web. Si acaba de ingresar ya está anotado; si había salido, volvió con su sesión. */
  async volvio(usuario: string, ip: string | null): Promise<void> {
    await this.anotar('INGRESO', usuario, ip, 'Volvió a abrir la web con su sesión iniciada', 0);
  }

  async revisar(ahora = Date.now()): Promise<void> {
    for (const { usuario, visto } of this.conectados.salieron(ahora)) {
      await this.anotar('SALIDA', usuario, null, 'Cerró la web o perdió la conexión', Math.round((ahora - visto) / 1_000));
    }
  }

  private async anotar(accion: 'INGRESO' | 'SALIDA', usuario: string, ip: string | null, detalle: string, haceSegundos: number): Promise<void> {
    if (await this.auditoria.registrarPresencia(accion, usuario, ip, detalle, haceSegundos)) {
      this.cambios.publicar({ tema: 'accesos', usuario: null, pestana: null });
    }
  }
}
