/** Datos conocidos al salir de la sede. Mismos nombres que en aprendizajeAutomatico/servicio/contratos.py. */
export interface TripDurationRequest {
  idVehiculo: number;
  idSede: number;
  salidaUtc: string;
  pedidosPlanificados: number;
  pesoKg: number;
}

export interface TripDurationPrediction {
  duracionSegundos: number;
  minimoSegundos: number;
  maximoSegundos: number;
  versionModelo: string;
}

export interface ModelStatus {
  activado: boolean;
  disponible: boolean;
  version: string | null;
}
