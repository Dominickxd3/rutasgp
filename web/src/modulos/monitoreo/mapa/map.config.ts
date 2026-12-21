export const SOURCE_ID = 'fleet-units';
export const CLUSTER_LAYER_ID = 'fleet-clusters';
export const CLUSTER_COUNT_LAYER_ID = 'fleet-cluster-count';
export const UNIT_HALO_LAYER_ID = 'fleet-unit-halo';
export const UNIT_DOT_LAYER_ID = 'fleet-unit-dot';
export const UNIT_LAYER_ID = 'fleet-unit';
export const UNIT_LABEL_LAYER_ID = 'fleet-unit-label';
export const GEOFENCE_SOURCE_ID = 'geofence-area';
export const GEOFENCE_FILL_LAYER_ID = 'geofence-fill';
export const GEOFENCE_LINE_LAYER_ID = 'geofence-line';
export const GEOFENCE_HANDLE_BEARING = 90;
export const DRAFT_SOURCE_ID = 'geofence-draft';
export const DRAFT_FILL_LAYER_ID = 'geofence-draft-fill';
export const DRAFT_LINE_LAYER_ID = 'geofence-draft-line';
export const HISTORY_OBSERVED_SOURCE_ID = 'history-observed';
export const HISTORY_GAP_SOURCE_ID = 'history-gaps';
export const HISTORY_MARKER_SOURCE_ID = 'history-markers';
export const CLICKABLE_LAYERS = [
  CLUSTER_LAYER_ID,
  CLUSTER_COUNT_LAYER_ID,
  UNIT_LAYER_ID,
  UNIT_LABEL_LAYER_ID,
  GEOFENCE_FILL_LAYER_ID,
  GEOFENCE_LINE_LAYER_ID,
];
export const FOCUS_ZOOM = 17;
export const CAR_PLATES = new Set(['CNK842', 'CWN696', 'BLH779']);

/**
 * Desde este zoom se ven los camiones de una sede y se oculta su ícono. Más lejos,
 * el ícono de la sede dice cuántos camiones tiene dentro.
 */
export const REVEAL_ZOOM = 18;
