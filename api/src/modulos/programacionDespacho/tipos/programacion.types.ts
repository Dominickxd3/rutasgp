export interface Persona { id: number; name: string }
export interface PersonaDespacho extends Persona { role: 'chofer' | 'auxiliar' }

export interface OrdenCamion { id: number; number: string; vehicleId: number; departureId: number; orderIds: number[]; confirmedBy: string; confirmedAt: string }
export interface CamionPorConfirmar { vehicleId: number; departureId: number; orders: number[] }
export interface SalidaProgramada { id: number; vehicleId: number; plate: string; time: string; returnTime: string | null; driver: Persona; assistant: Persona | null }

export interface Programacion {
  /** false = faltan las tablas del script 042: se puede ver, no guardar. */
  ready: boolean;
  /** false = falta la columna del script 043. */
  returnReady: boolean;
  /** false = falta el índice del script 044: una sola salida por camión y día. */
  tripsReady: boolean;
  /** false = faltan las tablas del script 045: no se pueden generar órdenes. */
  truckOrdersReady: boolean;
  /** Salidas con orden generada: su camión ya no acepta ni suelta pedidos. Una orden por salida. */
  truckOrders: OrdenCamion[];
  departures: SalidaProgramada[];
  /** Salidas de planta que detectó el GPS ese día. */
  exits: Array<{ vehicleId: number; at: string }>;
  /** Regresos a planta, hasta el mediodía siguiente. */
  entries: Array<{ vehicleId: number; at: string }>;
}

/** Una salida programada del historial de un camión, con lo que detectó el GPS (fechas ISO). */
export interface ViajeProgramado {
  date: string; time: string; returnTime: string | null; driver: string; assistant: string | null; exits: string[]; entries: string[];
}

/** departureId = el viaje que se corrige; null = un viaje nuevo. */
export interface NuevaSalida { date: string; vehicleId: number; departureId: number | null; time: string; returnTime: string | null; driverId: number; assistantId: number | null }
