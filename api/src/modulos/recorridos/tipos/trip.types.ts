import type { DetectedGpsStop } from '../../../comun/gps/stop-detection';

export interface TripSummary {
  idRecorrido: number;
  idVehiculo: number;
  placa: string;
  idSede: number | null;
  sedeNombre: string | null;
  fechaInicioUtc: string;
  fechaFinUtc: string | null;
  duracionSegundos: number | null;
  distanciaObservadaM: number | null;
  /** Parte de la distancia medida en línea recta entre lecturas sin señal; null si no se calculó. */
  distanciaSinSenalM?: number | null;
  cantidadPuntos: number;
  cantidadGaps: number;
  coberturaGpsPct: number | null;
  cantidadParadas: number;
  duracionParadasSeg: number;
  estado: 'EN_CURSO' | 'FINALIZADO' | 'INCOMPLETO' | 'OBSERVADO' | 'PARCIAL' | 'REPROCESADO';
  versionAlgoritmo: string | null;
  fechaProcesamientoUtc: string;
  origenObservado: boolean;
  /** Minutos descontados a las horas porque el reloj del GPS va adelantado; null si es correcto. */
  desfaseRelojMin: number | null;
  /** Lectura GPS con la que salió de la geocerca de planta; null si no se guardó. */
  salidaLatitud: number | null;
  salidaLongitud: number | null;
}

export interface PositionPoint {
  id: number;
  latitude: number;
  longitude: number;
  speed: number | null;
  engine: string | null;
  heading: number | null;
  gpsDate: Date;
}

export interface TripStopRecord {
  idParada: number;
  idRecorrido: number | null;
  idVehiculo: number;
  placa: string;
  fechaInicioUtc: string;
  fechaFinUtc: string;
  duracionSegundos: number;
  latitud: number;
  longitud: number;
  tipoDeteccion: string;
  tipoUbicacion: string;
  nivelConfianza: string;
  motivoConfianza: string | null;
  criterioDeteccion: string;
  idSede: number | null;
  versionAlgoritmo: string;
  idPosicionInicio: number | null;
  idPosicionFin: number | null;
  muestrasGps: number;
  coordenadasDistintas: number;
  timestampsDistintos: number;
  intervaloMaximoSeg: number;
  coberturaTemporalPct: number;
  coordenadasRepetidas: boolean;
  estadoMotorDominante: string;
}

export interface TripsIntegrityReport {
  generadoEnUtc: string;
  estado: 'OK' | 'ADVERTENCIA' | 'ERROR';
  resumen: {
    posiciones: number;
    eventosVigentes: number;
    recorridos: number;
    paradas: number;
  };
  controles: Record<string, number>;
  distribucion: {
    estados: Array<{ valor: string; cantidad: number }>;
    confianza: Array<{ valor: string; cantidad: number }>;
    ubicacion: Array<{ valor: string; cantidad: number }>;
    versiones: Array<{ valor: string; cantidad: number }>;
  };
  incidencias: Array<{
    codigo: string;
    severidad: 'ERROR' | 'ADVERTENCIA' | 'INFO';
    descripcion: string;
    cantidad: number;
  }>;
}

export interface StopManualSample {
  idParada: number;
  idRecorrido: number | null;
  idVehiculo: number;
  placa: string;
  estadoRecorrido: string | null;
  fechaInicioUtc: string;
  fechaFinUtc: string;
  duracionSegundos: number;
  latitud: number;
  longitud: number;
  tipoDeteccion: string;
  tipoUbicacion: string;
  nivelConfianza: string;
  motivoConfianza: string | null;
  criterioDeteccion: string;
  versionAlgoritmo: string;
  idPosicionInicio: number | null;
  idPosicionFin: number | null;
  muestrasGps: number;
  coordenadasDistintas: number;
  timestampsDistintos: number;
  intervaloMaximoSeg: number;
  coberturaTemporalPct: number;
  requiereValidacionFisica: true;
}

export type DetectedStop = DetectedGpsStop;
