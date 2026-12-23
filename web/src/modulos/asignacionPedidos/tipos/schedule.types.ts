export type Person = { id: number; name: string };
export type Staff = Person & { role: 'chofer' | 'auxiliar' };
export type Departure = { id: number; vehicleId: number; plate: string; time: string; returnTime: string | null; driver: Person; assistant: Person | null };
export type Exit = { vehicleId: number; at: string };
/** Una salida programada anterior; exits y entries son las horas reales de la geocerca. */
export type PastTrip = { date: string; time: string; returnTime: string | null; driver: string; assistant: string | null; exits: string[]; entries: string[] };
/** Salida con orden de despacho: ya no acepta ni suelta pedidos. Cada salida tiene su propia orden. */
export type TruckOrder = { id: number; number: string; vehicleId: number; departureId: number; orderIds: number[]; confirmedBy: string; confirmedAt: string };
export type Schedule = {
  /** false = la base todavía no tiene las tablas de órdenes: se ve, pero no se guarda. */
  ready: boolean;
  /** false = la base todavía no guarda la hora de retorno. */
  returnReady: boolean;
  /** false = la base todavía admite un solo viaje por camión y día. */
  tripsReady: boolean;
  /** false = la base todavía no guarda órdenes de despacho. */
  truckOrdersReady: boolean;
  truckOrders: TruckOrder[];
  departures: Departure[];
  exits: Exit[];
  /** Regresos a planta detectados por el GPS. */
  entries: Exit[];
};
