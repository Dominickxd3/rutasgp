import type { CustomerClassification } from '../configuracion/map-styles.config';
import type { PlaceCustomer } from '../tipos/geofence.types';

/** Clasificación de un lugar con varios clientes: la que comparten todos, o ninguna si son de tipos distintos. */
export function clasificacionComun(principal: CustomerClassification | null, otros: PlaceCustomer[] = []): CustomerClassification | null {
  return otros.every(({ classification }) => (classification ?? null) === principal) ? principal : null;
}
