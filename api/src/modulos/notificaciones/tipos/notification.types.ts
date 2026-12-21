export type NotificationKind = 'salida' | 'retorno' | 'sin-senal' | 'senal';

export interface FleetNotification {
  /** Estable: el mismo hecho tiene siempre el mismo id. */
  id: string;
  kind: NotificationKind;
  unitId: string;
  plate: string;
  sede: string | null;
  at: string;
}
