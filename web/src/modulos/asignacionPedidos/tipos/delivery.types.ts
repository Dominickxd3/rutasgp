export type DeliveryResult = 'COMPLETA' | 'PARCIAL' | 'RECHAZADA' | 'NO_REALIZADA';
/** Lo que el chofer guardó al cerrar un pedido en la app. */
export type Delivery = {
  id: string; confirmedAt: string; plate: string; orderId: number | null; order: string; customerId: number | null; customer: string;
  result: DeliveryResult; receiver: string | null; notes: string | null;
  /** ageSeconds > 0: el celular no tenía señal y envió su última posición conocida. */
  position: { latitude: number; longitude: number; accuracyMeters: number | null; ageSeconds: number } | null;
  geofence: { status: 'DENTRO' | 'FUERA' | 'SIN_GEOCERCA' | 'SIN_UBICACION'; meters: number | null; name: string | null };
  photos: { id: string; type: string }[];
};
export type DeliveryList = { deliveries: Delivery[]; truncated: boolean };
