export type NotificationKind = 'salida' | 'retorno' | 'sin-senal' | 'senal'
  | 'celular-salida' | 'celular-ingreso' | 'celular-sin-senal' | 'celular-senal' | 'celular-gps-apagado' | 'celular-sin-permiso'
  | 'celular-apagado' | 'celular-ubicacion' | 'celular-bateria' | 'celular-detenido'
  | 'pedido-anulado' | 'sin-orden' | 'trasbordo-evidencia' | 'trasbordo-pendiente' | 'checklist' | 'checklist-fallas' | 'checklist-riesgo';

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
  /** Solo en «sin-orden»: camión con pedidos que esperó demasiado su orden de despacho. */
  load?: { since: string; orders: number; status: 'ESPERA' | 'CON_ORDEN' | 'SIN_CARGA'; orderedAt: string | null };
  /** Solo en los avisos «trasbordo-…»: a quién se le entregó o se le iba a entregar. */
  transfer?: { to: string | null; orders: number; status: 'FALTA' | 'RESUELTO'; resolvedAt: string | null };
  /** Solo en los avisos «celular-…». `last`: último dato recibido antes de callar. */
  /** `position`: dónde estaba al ocurrir el aviso. */
  /** `moving`: iba en marcha al callar. `stop`: parada larga; `to` null = sigue detenido; `reply` = lo que contestó el chofer (app 1.17 o posterior). */
  phone?: { deviceId: string; model: string | null; battery?: number; last?: string; moving?: boolean; position?: { latitude: number; longitude: number }; stop?: { from: string; to: string | null; reply?: { status: string; reason: string | null; notes: string | null; skipReason: string | null; foreignClient: string | null } } };
  /** Solo en los avisos de checklist. */
  checklist?: { id: string; date: string; inspector: string; findings: number };
}
