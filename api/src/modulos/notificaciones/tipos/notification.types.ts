export type NotificationKind = 'salida' | 'retorno' | 'sin-senal' | 'senal'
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
  /** Solo en los avisos de checklist. */
  checklist?: { id: string; date: string; inspector: string; findings: number };
}
