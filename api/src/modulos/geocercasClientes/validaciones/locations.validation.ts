import { BadRequestException } from '@nestjs/common';

import { parseClientGeofence, type ClientGeofenceInput } from './client-geofences.validation';

/** Filas que acepta una importación de una sola vez. */
export const MAX_IMPORT_ROWS = 1_000;

/**
 * Nombre de `x-usuario` para la auditoría. En la web lo pone el guard con el usuario
 * que inició sesión; con la clave de API es lo que declare quien llama.
 */
export function parseUserHeader(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80);
  return clean || null;
}

/** Fecha YYYY-MM-DD (día de Lima); sin valor, hoy. */
export function parseLimaDay(value: unknown, now = new Date()): string {
  if (value === undefined || value === null || value === '') {
    return new Date(now.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
  }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new BadRequestException('La fecha debe tener el formato AAAA-MM-DD.');
  }
  return value;
}

/** Cuerpo de POST /client-geofences/import: `{ rows: [...] }` con el mismo formato que una geocerca. */
export function parseImport(value: unknown): ClientGeofenceInput[] {
  const rows = value && typeof value === 'object' ? (value as { rows?: unknown }).rows : undefined;
  if (!Array.isArray(rows) || rows.length === 0) throw new BadRequestException('No hay filas para importar.');
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new BadRequestException(`Se pueden importar hasta ${MAX_IMPORT_ROWS} ubicaciones a la vez.`);
  }
  return rows.map((row, index) => {
    try {
      return parseClientGeofence(row);
    } catch (error) {
      const detail = error instanceof BadRequestException ? error.message : 'no es válida';
      throw new BadRequestException(`Fila ${index + 1}: ${detail}`);
    }
  });
}
