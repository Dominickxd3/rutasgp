/** Única área que puede hacer el checklist pre-uso. */
export const AREA_CHECKLIST = 'COM DISTRIBUCION - 2020';

export interface FilaTrabajador {
  dni: string;
  nombres: string | null;
  apellido_paterno: string | null;
  apellido_materno: string | null;
  cargo: string | null;
  area: string | null;
}

export interface PersonaChecklist {
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string;
  area: string;
}

const limpio = (valor: string | null): string => (valor ?? '').replace(/\s+/g, ' ').trim();

const comparable = (valor: string | null): string =>
  limpio(valor).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();

/** Devuelve el DNI solo si tiene exactamente 8 dígitos. */
export function leerDni(body: unknown): string | null {
  const dni = body && typeof body === 'object' ? (body as { dni?: unknown }).dni : undefined;
  return typeof dni === 'string' && /^[0-9]{8}$/.test(dni) ? dni : null;
}

/** null si no hay una única persona o si pertenece a otra área. */
export function personaAutorizada(filas: readonly FilaTrabajador[]): PersonaChecklist | null {
  if (filas.length !== 1) return null;
  const fila = filas[0];
  if (comparable(fila.area) !== AREA_CHECKLIST) return null;
  return {
    dni: fila.dni.trim(),
    nombres: limpio(fila.nombres),
    apellidos: limpio(`${fila.apellido_paterno ?? ''} ${fila.apellido_materno ?? ''}`),
    cargo: limpio(fila.cargo),
    area: AREA_CHECKLIST,
  };
}

/** Tope de consultas por celular, para que nadie recorra DNI uno por uno. Vive en memoria. */
export class LimiteConsultas {
  private readonly ventanas = new Map<string, { desde: number; total: number }>();

  constructor(
    private readonly maximo = 20,
    private readonly ventanaMs = 10 * 60_000,
    private readonly ahora: () => number = Date.now,
  ) {}

  permitir(clave: string): boolean {
    const t = this.ahora();
    if (this.ventanas.size >= 1_000) {
      for (const [k, v] of this.ventanas) if (t - v.desde >= this.ventanaMs) this.ventanas.delete(k);
    }
    const actual = this.ventanas.get(clave);
    if (!actual || t - actual.desde >= this.ventanaMs) {
      this.ventanas.set(clave, { desde: t, total: 1 });
      return true;
    }
    actual.total += 1;
    return actual.total <= this.maximo;
  }
}
