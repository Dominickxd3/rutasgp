export type DeliveryPoint = {
  id: number; name: string; address: string | null; district: string | null; reference: string | null; schedule: string | null;
  latitude: number | null; longitude: number | null;
  /** Solo VALIDADO: aprobado por el jefe en GP Comercial. */
  status: string;
  localCode: string | null;
};
/** Dónde se entrega un pedido. */
export type OrderPlace = {
  orderId: number; clientId: number | null; localCode: string | null; clientLocals: number; clientPoints: number;
  status: 'LISTO' | 'ELEGIR' | 'POR_APROBAR' | 'FALTA_UBICAR';
  /** Lo eligió una persona, no salió del pedido. */
  chosen: boolean;
  point: DeliveryPoint | null;
  /** Dirección y observación escritas en el ERP. */
  address: string | null; district: string | null; notes: string | null;
};
/** `ready` en false: la base todavía no deja elegir a mano. */
export type PlacesOfDay = { ready: boolean; places: OrderPlace[] };
