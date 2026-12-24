export type NotificationKind = 'salida' | 'retorno' | 'sin-senal' | 'senal'
  | 'celular-salida' | 'celular-ingreso' | 'celular-sin-senal' | 'celular-senal' | 'celular-gps-apagado' | 'celular-sin-permiso'
  | 'celular-apagado' | 'celular-ubicacion' | 'celular-bateria' | 'celular-detenido'
  | 'pedido-anulado' | 'checklist' | 'checklist-fallas' | 'checklist-riesgo';

export interface FleetNotification {
  /** Estable: el mismo hecho tiene siempre el mismo id. */
  id: string;
  kind: NotificationKind;
  unitId: string;
  plate: string;
  sede: string | null;
  at: string;
  /** Solo en «pedido-anulado»: el pedido que el ERP anuló cuando ya estaba en ese camión. */
  order?: { number: string };
  /** Solo en los avisos «celular-…». `last`: último dato recibido antes de callar. */
  /** `moving`: iba en marcha al callar. `stop`: parada larga; `to` null = sigue detenido. */
  phone?: { deviceId: string; model: string | null; battery?: number; last?: string; moving?: boolean; stop?: { from: string; to: string | null; latitude: number; longitude: number } };
  /** Solo en los avisos de checklist. */
  checklist?: { id: string; date: string; inspector: string; findings: number };
}
