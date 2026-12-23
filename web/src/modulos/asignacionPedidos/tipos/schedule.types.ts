export type Person = { id: number; name: string };
export type Staff = Person & { role: 'chofer' | 'auxiliar' };
export type Departure = { vehicleId: number; plate: string; time: string; returnTime: string | null; driver: Person; assistant: Person | null };
export type Exit = { vehicleId: number; at: string };
export type Schedule = {
  /** false = la base todavía no tiene las tablas de órdenes: se ve, pero no se guarda. */
  ready: boolean;
  /** false = la base todavía no guarda la hora de retorno. */
  returnReady: boolean;
  order: { number: string; status: 'BORRADOR' | 'CONFIRMADA'; createdBy: string; confirmedBy: string | null } | null;
  departures: Departure[];
  exits: Exit[];
  /** Regresos a planta detectados por el GPS. */
  entries: Exit[];
};
