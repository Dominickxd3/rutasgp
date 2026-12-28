export type TransferType = 'PROPIO' | 'CLIENTE' | 'AGENCIA';
export type TransferReason = 'NO_LLEGA' | 'EXCESO_CARGA' | 'FALLA_CAMION' | 'RECOGE_CLIENTE' | 'ENVIO_PROVINCIA' | 'OTRO';
export type TransferPhotoType = 'ENTREGA' | 'RECEPCION' | 'MERCADERIA' | 'GUIA' | 'COMPROBANTE';
type Position = { latitude: number; longitude: number };
/** Un camión de la empresa en el trasbordo, con quién iba. */
export type TransferTruck = { orderId: number; number: string; vehicleId: number; plate: string; driver: string; assistant: string | null; position: (Position & { at: string }) | null };
export type TransferPhoto = { id: string; type: TransferPhotoType; source: 'WEB' | 'APP'; by: string; at: string; takenAt: string | null; position: Position | null };
export type Transfer = {
  id: number; type: TransferType; reason: TransferReason; note: string | null; date: string; at: string; registeredBy: string; registeredAt: string;
  from: TransferTruck;
  /** null = recibió el cliente o una agencia. */
  to: TransferTruck | null;
  plate: string | null; receiver: string | null; document: string | null; agency: string | null; voucher: string | null;
  /** Distancia entre los dos camiones según el GPS. */
  meters: number | null;
  orders: Array<{ id: number; number: string | null; client: string | null; zone: string | null; weightKg: number | null }>;
  photos: TransferPhoto[];
  /** Fotografías obligatorias que faltan. */
  missing: TransferPhotoType[];
  received: { ok: boolean; note: string | null; by: string; at: string } | null;
  cancelled: { by: string; at: string; reason: string } | null;
};
/** Lo decidido antes de salir. NINGUNO = su ruta es de trasbordos, pero esta vez se reparte normal. */
export type TransferPlan = { orderId: number; to: 'CLIENTE' | 'AGENCIA' | 'NINGUNO'; agency: string | null; place: string | null };
/** `ready` en false: falta activar los trasbordos en la base. */
export type Transfers = { ready: boolean; transfers: Transfer[]; plans: TransferPlan[] };
export type NewTransfer = {
  orderId: number; date: string; orders: number[]; type: TransferType; reason: TransferReason; note: string | null; at: string | null;
  truck: { orderId: number } | { vehicleId: number; time: string; driverId: number; assistantId: number | null; departureId: number | null } | null;
  plate: string | null; receiver: string | null; document: string | null; agency: string | null; voucher: string | null;
};
