export interface FilaSinOrden {
  vehicleId: number; unitId: string; plate: string; orderId: number; since: Date;
  /** Cuándo entró por fin en una orden; null = nunca. */
  orderedAt: Date | null;
  /** Sigue a bordo y sin orden. */
  waiting: boolean;
}
export interface CamionSinOrden {
  vehicleId: number; unitId: string; plate: string; since: Date; orders: number;
  /** ESPERA = todavía le falta; CON_ORDEN = se le creó en `orderedAt`; SIN_CARGA = se le retiraron los pedidos. */
  status: 'ESPERA' | 'CON_ORDEN' | 'SIN_CARGA';
  orderedAt: Date | null;
}

/** Quien llena un camión confirma varias cargas seguidas: es un solo aviso, no uno por carga. */
const MISMA_CARGA_MS = 2 * 60 * 60_000;

export function agruparSinOrden(filas: FilaSinOrden[]): CamionSinOrden[] {
  const grupos: FilaSinOrden[][] = [];
  for (const fila of [...filas].sort((a, b) => a.vehicleId - b.vehicleId || a.since.getTime() - b.since.getTime())) {
    const ultimo = grupos.at(-1)?.at(-1);
    if (ultimo?.vehicleId === fila.vehicleId && fila.since.getTime() - ultimo.since.getTime() <= MISMA_CARGA_MS) grupos.at(-1)!.push(fila);
    else grupos.push([fila]);
  }
  return grupos.map((grupo) => {
    const [{ vehicleId, unitId, plate, since }] = grupo;
    const ordenes = grupo.flatMap(({ orderedAt }) => orderedAt?.getTime() ?? []);
    const espera = grupo.some(({ waiting }) => waiting);
    return { vehicleId, unitId, plate, since, orders: new Set(grupo.map(({ orderId }) => orderId)).size,
      status: espera ? 'ESPERA' : ordenes.length ? 'CON_ORDEN' : 'SIN_CARGA',
      orderedAt: !espera && ordenes.length ? new Date(Math.max(...ordenes)) : null };
  });
}
