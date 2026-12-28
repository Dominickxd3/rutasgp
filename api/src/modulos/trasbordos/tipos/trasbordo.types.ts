export type TipoTrasbordo = 'PROPIO' | 'CLIENTE' | 'AGENCIA';
export type MotivoTrasbordo = 'NO_LLEGA' | 'EXCESO_CARGA' | 'FALLA_CAMION' | 'RECOGE_CLIENTE' | 'ENVIO_PROVINCIA' | 'OTRO';
export type TipoFoto = 'ENTREGA' | 'RECEPCION' | 'MERCADERIA' | 'GUIA' | 'COMPROBANTE';

export interface NuevoTrasbordo {
  /** Orden de despacho de la que salen los pedidos. */
  orderId: number; date: string; orders: number[];
  type: TipoTrasbordo; reason: MotivoTrasbordo; note: string | null;
  /** null = ahora. */
  at: Date | null;
  /** Solo PROPIO: el camión ya tiene orden, o se le programa la salida y se le crea en el mismo paso. `departureId` = viaje ya programado que se usa. */
  truck: { orderId: number } | { vehicleId: number; time: string; driverId: number; assistantId: number | null; departureId: number | null } | null;
  /** CLIENTE: placa, nombre y documento. AGENCIA: nombre de la agencia y comprobante de envío. */
  plate: string | null; receiver: string | null; document: string | null; agency: string | null; voucher: string | null;
}

export interface Posicion { latitude: number; longitude: number; at: string }
export interface Tripulacion { orderId: number; number: string; vehicleId: number; plate: string; driver: string; assistant: string | null; position: Posicion | null }
export interface PedidoTrasbordado { id: number; number: string | null; client: string | null; zone: string | null; weightKg: number | null }
export interface FotoTrasbordo { id: string; type: TipoFoto; source: 'WEB' | 'APP'; by: string; at: string; takenAt: string | null; position: { latitude: number; longitude: number } | null }

export interface Trasbordo {
  id: number; type: TipoTrasbordo; reason: MotivoTrasbordo; note: string | null;
  /** Día de la orden de despacho de origen. */
  date: string; at: string; registeredBy: string; registeredAt: string;
  from: Tripulacion;
  /** null = recibió alguien de fuera. */
  to: Tripulacion | null;
  plate: string | null; receiver: string | null; document: string | null; agency: string | null; voucher: string | null;
  /** Distancia entre los dos camiones; null si falta el GPS de alguno. */
  meters: number | null;
  orders: PedidoTrasbordado[]; photos: FotoTrasbordo[];
  /** Fotografías obligatorias que todavía no llegan. */
  missing: TipoFoto[];
  /** Lo que confirmó desde la app el chofer que recibió. */
  received: { ok: boolean; note: string | null; by: string; at: string } | null;
  cancelled: { by: string; at: string; reason: string } | null;
}

export type DestinoPrevisto = 'CLIENTE' | 'AGENCIA' | 'NINGUNO';
/** Lo que se decidió antes de salir para un pedido. */
export interface MarcaTrasbordo { orderId: number; to: DestinoPrevisto; agency: string | null; place: string | null }

/** Lo que la app necesita saber del trasbordo de cada pedido. */
export interface TrasbordosDelCamion {
  /** Ya los recibió el cliente o la agencia: dejan de mostrarse. */
  entregados: Set<number>;
  previstos: Map<number, MarcaTrasbordo>;
  /** Pedidos que vinieron de otro camión, con su placa. */
  recibidos: Map<number, string>;
}
/** Un trasbordo visto desde el celular de uno de los dos camiones. */
export interface TrasbordoCelular {
  id: number; type: TipoTrasbordo; role: 'ENTREGA' | 'RECEPCION'; at: string;
  fromPlate: string; toPlate: string | null; agency: string | null;
  orders: Array<{ id: number; number: string | null; client: string | null }>;
  /** Fotografías que le tocan a este camión y las que aún faltan. */
  photoTypes: TipoFoto[]; missingPhotos: TipoFoto[];
  /** Falta que el chofer que recibe diga si llegó todo conforme. */
  confirmPending: boolean;
}

export interface AvisoTrasbordo {
  kind: 'trasbordo-evidencia' | 'trasbordo-pendiente'; key: string; unitId: string; plate: string; at: Date;
  status: 'FALTA' | 'RESUELTO'; to: string | null; orders: number; resolvedAt: Date | null;
}
