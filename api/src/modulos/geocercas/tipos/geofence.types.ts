export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface StoredGeofence {
  idGeocerca: string;
  idSede: number;
  sedeCodigo: string;
  sedeNombre: string;
  nombre: string;
  tipoForma: 'POLIGONO' | 'CIRCULO';
  vertices: LatLng[];
  radius?: number;
}

export interface GeofenceEventRecord {
  idEvento: number;
  idVehiculo: number;
  placa: string;
  idSede: number;
  sedeNombre: string;
  idGeocerca: string | null;
  geocercaNombre: string | null;
  tipoEvento: 'SALIDA' | 'ENTRADA';
  fechaGpsUtc: string;
  idPosicion: number;
  latitud: number;
  longitud: number;
  velocidadKmh: number;
  estado: string;
}

export interface PlantMoment {
  at: string;
  /** El GPS no reportó durante el cruce: ocurrió en algún momento de este intervalo. */
  between: { from: string; to: string } | null;
}

export interface PlantTrip {
  /** Nulo si ya estaba fuera al empezar el periodo. */
  departure: PlantMoment | null;
  return: PlantMoment | null;
}

export interface PlantMovementRow {
  vehicleId: number;
  plate: string;
  kind: 'CAMION' | 'CELULAR';
  model: string | null;
  assignedPlate: string | null;
  sedeId: number;
  sedeName: string;
  /** CERCA: fuera del polígono pero sin alejarse (maniobras o estacionado al lado). */
  place: 'PLANTA' | 'CERCA' | 'RUTA';
  lastReadingAt: string;
  trips: PlantTrip[];
}
