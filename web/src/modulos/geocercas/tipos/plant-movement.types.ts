export interface PlantMoment {
  at: string;
  /** El GPS no reportó durante el cruce: ocurrió en algún momento de este intervalo. */
  between: { from: string; to: string } | null;
}

export interface PlantTrip {
  /** Nulo si ya estaba fuera al empezar el día. */
  departure: PlantMoment | null;
  return: PlantMoment | null;
}

export interface PlantMovement {
  vehicleId: number;
  plate: string;
  kind: 'CAMION' | 'CELULAR';
  model: string | null;
  assignedPlate: string | null;
  sedeId: number;
  sedeName: string;
  place: 'PLANTA' | 'CERCA' | 'RUTA';
  lastReadingAt: string;
  trips: PlantTrip[];
}
