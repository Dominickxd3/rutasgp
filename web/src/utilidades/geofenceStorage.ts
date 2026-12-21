import {
  clampGeofenceRadius,
  MIN_POLYGON_VERTICES,
  type LatLng,
} from './geo';
import type { Geofence, GeofenceRecord } from '../modulos/geocercas/tipos/geofence.types';
import { validGeofenceColor } from '../modulos/geocercas/utilidades/geofence-appearance.utils';

const STORAGE_KEY = 'fleetmap.geofences.v2';
const LEGACY_STORAGE_KEY = 'fleetmap.geofence.v1';
const MAX_STORED_VERTICES = 200;

function isLatitude(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= -90 &&
    value <= 90
  );
}

function isLongitude(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= -180 &&
    value <= 180
  );
}

function parseVertices(value: unknown): LatLng[] | null {
  if (!Array.isArray(value) || value.length > MAX_STORED_VERTICES) {
    return null;
  }

  const vertices: LatLng[] = [];

  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) {
      return null;
    }

    const candidate = entry as Record<string, unknown>;

    if (
      !isLatitude(candidate.latitude) ||
      !isLongitude(candidate.longitude)
    ) {
      return null;
    }

    vertices.push({
      latitude: candidate.latitude,
      longitude: candidate.longitude,
    });
  }

  return vertices.length >= MIN_POLYGON_VERTICES ? vertices : null;
}

function parseGeofence(value: unknown): Geofence | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;

  if (candidate.shape === 'polygon') {
    const vertices = parseVertices(candidate.vertices);

    return vertices ? { shape: 'polygon', vertices } : null;
  }

  // Formato circular actual y formato anterior sin `shape`.
  const { latitude, longitude, radius } = candidate;

  if (
    !isLatitude(latitude) ||
    !isLongitude(longitude) ||
    typeof radius !== 'number' ||
    !Number.isFinite(radius)
  ) {
    return null;
  }

  return {
    shape: 'circle',
    latitude,
    longitude,
    radius: clampGeofenceRadius(radius),
  };
}

/** Sede mientras responde el servidor (y si no responde). La que vale es la de la base de datos. */
export const DEFAULT_GRUPO_PECUARIO_GEOFENCES: GeofenceRecord[] = [
  {
    id: 'geofence-migrated',
    name: 'Grupo Pecuario',
    sedeNombre: 'Grupo Pecuario S.A.C.',
    geometry: {
      shape: 'polygon',
      vertices: [
        { latitude: -11.98040819865227, longitude: -77.01425991960305 },
        { latitude: -11.980762839547793, longitude: -77.01375408029418 },
        { latitude: -11.980256994415205, longitude: -77.01339583418543 },
        { latitude: -11.979539281967712, longitude: -77.01295102884262 },
        { latitude: -11.97915166098531, longitude: -77.01367922121736 },
        { latitude: -11.979803049934011, longitude: -77.01405427346178 },
      ],
    },
  },
];

/** Recupera la geocerca guardada en el navegador, si es válida. */
function parseRecords(value: unknown): GeofenceRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const records = value.flatMap<GeofenceRecord>((entry, index) => {
    if (typeof entry !== 'object' || entry === null) {
      return [];
    }

    const candidate = entry as Record<string, unknown>;
    const geometry = parseGeofence(candidate.geometry);

    if (!geometry || typeof candidate.id !== 'string') {
      return [];
    }

    const name =
      typeof candidate.name === 'string' && candidate.name.trim()
        ? candidate.name.trim()
        : `Geocerca ${index + 1}`;

    const sedeNombre =
      typeof candidate.sedeNombre === 'string' && candidate.sedeNombre.trim()
        ? candidate.sedeNombre.trim()
        : (candidate.id === 'geofence-migrated' || candidate.id === 'b78a83d4-5901-4287-8fa8-e71ff0e2aa5e'
            ? 'Grupo Pecuario S.A.C.'
            : undefined);

    const purpose = candidate.purpose === 'cliente' || candidate.purpose === 'sede' || candidate.purpose === 'zona'
      ? candidate.purpose : undefined;
    return [{ id: candidate.id, name, geometry, ...(sedeNombre ? { sedeNombre } : {}),
      ...(purpose ? { purpose } : {}), ...(validGeofenceColor(candidate.color) ? { color: candidate.color } : {}) }];
  });

  return records.length > 0 ? records : DEFAULT_GRUPO_PECUARIO_GEOFENCES;
}

/** Recupera todas las geocercas y migra el formato anterior de una sola. */
export function loadGeofences(): GeofenceRecord[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (raw) {
      const records = parseRecords(JSON.parse(raw) as unknown);
      // La sede siempre debe estar presente
      return records.some((record) => record.id === 'geofence-migrated')
        ? records : [...DEFAULT_GRUPO_PECUARIO_GEOFENCES, ...records];
    }

    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    const legacy = legacyRaw
      ? parseGeofence(JSON.parse(legacyRaw) as unknown)
      : null;

    if (legacy) {
      return [
        { id: 'geofence-migrated', name: 'Grupo Pecuario', sedeNombre: 'Grupo Pecuario S.A.C.', geometry: legacy },
      ];
    }

    return DEFAULT_GRUPO_PECUARIO_GEOFENCES;
  } catch {
    return DEFAULT_GRUPO_PECUARIO_GEOFENCES;
  }
}


/** Persiste la colección completa de geocercas en el navegador. */
export function saveGeofences(geofences: GeofenceRecord[]): void {
  try {
    if (geofences.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
      return;
    }

    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(geofences));
    window.localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // El almacenamiento puede estar bloqueado (modo privado); la geocerca
    // sigue funcionando durante la sesión actual.
  }
}
