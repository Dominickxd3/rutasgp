export interface FleetUnit {
  idUnidad: string;
  placa: string;
  cliente: string | null;
  estadoMotor: string;
  motorEncendido: boolean;
  velocidad: number;
  latitud: number;
  longitud: number;
  orientacion: number;
  bateria: number | null;
  kilometraje: number | null;
  fecha: string | null;
  modulo: string | null;
}

export interface FleetSnapshot {
  units: FleetUnit[];
  total: number;
  moving: number;
  stopped: number;
  updatedAt: string;
  stale: boolean;
  warning?: string;
}

/** Filtros de la flota: estado de movimiento o «En sede» (ubicación). */
export type FleetFilter = 'all' | 'moving' | 'idle' | 'stopped' | 'sede';
