import { Injectable, type OnModuleDestroy } from '@nestjs/common';

import type { Cambio, LoteCambios, TemaCambio } from '../tipos/cambio.types';

const MAX_GUARDADOS = 300;

/**
 * Cambios recientes en memoria. La web deja una consulta abierta y se responde en cuanto hay
 * algo nuevo: funciona detrás de IIS sin configurar nada. Las escrituras y estas consultas van
 * siempre a la copia principal de la API (balanceador/routing.ts).
 */
@Injectable()
export class CambiosService implements OnModuleDestroy {
  private readonly arranque = Date.now().toString(36);
  private ultimo = 0;
  private cerrado = false;
  private guardados: Array<{ numero: number; cambio: Cambio }> = [];
  private readonly esperando = new Set<() => void>();

  publicar(cambio: Omit<Cambio, 'fecha'>): void {
    this.ultimo += 1;
    this.guardados.push({ numero: this.ultimo, cambio: { ...cambio, fecha: new Date().toISOString() } });
    if (this.guardados.length > MAX_GUARDADOS) this.guardados.shift();
    this.despertar();
  }

  /** Responde al instante si hay novedades desde `cursor`; si no, espera hasta `esperaMs`. */
  async esperar(cursor: string | undefined, esperaMs: number): Promise<LoteCambios> {
    if (!cursor) return this.lote([], false);
    const [arranque, numero] = cursor.split('.');
    const desde = Number(numero);
    const perdido = arranque !== this.arranque || !Number.isInteger(desde) || desde > this.ultimo
      || desde < this.ultimo - this.guardados.length;
    if (perdido) return this.lote([], true);
    if (desde === this.ultimo) {
      await new Promise<void>((resolve) => {
        const listo = () => { clearTimeout(limite); this.esperando.delete(listo); resolve(); };
        const limite = setTimeout(listo, esperaMs);
        this.esperando.add(listo);
      });
    }
    return this.lote(this.guardados.filter((item) => item.numero > desde).map((item) => item.cambio), false);
  }

  /** Para los celulares: solo dice si cambió algo de esos temas, sin contar qué ni quién. */
  async esperarTemas(temas: readonly TemaCambio[], cursor: string | undefined, esperaMs: number): Promise<{ cursor: string; actualizar: boolean }> {
    const limite = Date.now() + esperaMs;
    let actual = cursor;
    for (;;) {
      const lote = await this.esperar(actual, Math.max(0, limite - Date.now()));
      const actualizar = lote.recargar || lote.cambios.some(({ tema }) => temas.includes(tema));
      if (!actual || actualizar || this.cerrado || Date.now() >= limite) return { cursor: lote.cursor, actualizar };
      actual = lote.cursor;
    }
  }

  /** Sin esto, apagar la API esperaría a las consultas abiertas. */
  onModuleDestroy(): void { this.cerrado = true; this.despertar(); }

  private despertar(): void { [...this.esperando].forEach((listo) => listo()); }

  private lote(cambios: Cambio[], recargar: boolean): LoteCambios {
    return { cursor: `${this.arranque}.${this.ultimo}`, cambios, recargar };
  }
}
