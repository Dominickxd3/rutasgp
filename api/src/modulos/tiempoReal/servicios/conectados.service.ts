import { Injectable } from '@nestjs/common';

import type { PersonaConectada } from '../tipos/cambio.types';

/** La web consulta cada 20 s como mucho: pasado esto se da por cerrada. */
const VIGENCIA_MS = 45_000;

/** Un corte de red o el equipo en reposo un momento no cuentan como salida. */
const SALIDA_MS = 5 * 60_000;

interface Pestana { usuario: string; nombre: string; desde: number; visto: number }

/** Quién tiene la web abierta ahora. Solo en memoria: el historial de ingresos está en Auditoría. */
@Injectable()
export class ConectadosService {
  private readonly pestanas = new Map<string, Pestana>();
  /** Último contacto de cada persona, hasta que se da por salida. */
  private readonly ultimos = new Map<string, number>();

  /** Devuelve si la persona acaba de abrir la web. */
  visto(pestana: string, usuario: string, nombre: string, ahora = Date.now()): boolean {
    this.limpiar(ahora);
    const nueva = ![...this.pestanas.values()].some((item) => item.usuario === usuario);
    this.ultimos.set(usuario, ahora);
    const clave = `${usuario}|${pestana}`;
    this.pestanas.set(clave, { usuario, nombre, desde: this.pestanas.get(clave)?.desde ?? ahora, visto: ahora });
    return nueva;
  }

  /** Quienes llevan demasiado sin dar señales. Cada uno se devuelve una sola vez. */
  salieron(ahora = Date.now()): Array<{ usuario: string; visto: number }> {
    const idos = [...this.ultimos].filter(([, visto]) => ahora - visto > SALIDA_MS).map(([usuario, visto]) => ({ usuario, visto }));
    idos.forEach(({ usuario }) => this.ultimos.delete(usuario));
    return idos;
  }

  lista(ahora = Date.now()): PersonaConectada[] {
    this.limpiar(ahora);
    const personas = new Map<string, { nombre: string; desde: number; pestanas: number }>();
    for (const { usuario, nombre, desde } of this.pestanas.values()) {
      const actual = personas.get(usuario);
      personas.set(usuario, { nombre, desde: Math.min(desde, actual?.desde ?? desde), pestanas: (actual?.pestanas ?? 0) + 1 });
    }
    return [...personas].sort((a, b) => a[1].desde - b[1].desde)
      .map(([usuario, item]) => ({ usuario, ...item, desde: new Date(item.desde).toISOString() }));
  }

  private limpiar(ahora: number): void {
    for (const [clave, item] of this.pestanas) if (ahora - item.visto > VIGENCIA_MS) this.pestanas.delete(clave);
  }
}
