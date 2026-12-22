import type { ImportRow, LocationRow } from '../tipos/location.types';
import { KIND_LABEL } from './locations.utils';

export const CSV_TEMPLATE = 'nombre;latitud;longitud;radio_m;cliente_erp\nBodega San Martín;-12.04610;-77.04280;60;1520\n';
export const MAX_IMPORT_ROWS = 1_000;

function cell(value: string | number | null): string {
  const text = value === null ? '' : String(value);
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * CSV para Excel en español: separador «;», coma decimal y BOM para que abra con tildes.
 */
export function locationsToCsv(rows: LocationRow[]): string {
  const number = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
  const header = ['Ubicación', 'Tipo', 'Detalle', 'Cliente ERP', 'Estado', 'Forma', 'Latitud', 'Longitud',
    'Radio (m)', 'Superficie (m²)', 'Camiones dentro', 'Guardada en'];
  const lines = rows.map((row) => {
    const center = row.geometry.shape === 'circle' ? row.geometry
      : { latitude: row.geometry.vertices.reduce((s, v) => s + v.latitude, 0) / row.geometry.vertices.length,
        longitude: row.geometry.vertices.reduce((s, v) => s + v.longitude, 0) / row.geometry.vertices.length };
    return [row.name, KIND_LABEL[row.kind], row.subtitle, row.clienteId, row.active ? 'Activa' : 'Inactiva',
      row.geometry.shape === 'circle' ? 'Círculo' : 'Polígono', number(center.latitude, 6), number(center.longitude, 6),
      row.geometry.shape === 'circle' ? Math.round(row.geometry.radius) : null, Math.round(row.areaM2),
      row.vehiclesInside, row.storage === 'servidor' ? 'Servidor' : 'Este navegador'].map(cell).join(';');
  });
  return `\uFEFF${[header.join(';'), ...lines].join('\r\n')}\r\n`;
}

function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (quoted) {
      if (char === '"' && line[i + 1] === '"') { current += '"'; i += 1; } else if (char === '"') quoted = false;
      else current += char;
    } else if (char === '"') quoted = true;
    else if (char === separator) { cells.push(current.trim()); current = ''; } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

function toNumber(value: string | undefined): number {
  if (!value) return Number.NaN;
  return Number(value.replace(/\s/g, '').replace(',', '.'));
}

/**
 * Lee un CSV de ubicaciones (columnas nombre, latitud, longitud, radio_m opcional y
 * cliente_erp, obligatorio al importar clientes; separador «;» o «,»). Devuelve las filas válidas y los errores por línea.
 */
export function parseLocationsCsv(text: string, defaultRadius: number, kind: 'cliente' | 'zona'): { rows: ImportRow[]; errors: string[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((line) => line.trim());
  if (!lines.length) return { rows: [], errors: ['El archivo está vacío.'] };
  const separator = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const header = splitLine(lines[0], separator).map((name) => name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const col = (...names: string[]) => header.findIndex((name) => names.some((n) => name.startsWith(n)));
  const idx = { name: col('nombre', 'name', 'ubicacion'), lat: col('latitud', 'lat'), lon: col('longitud', 'lon', 'lng'),
    radius: col('radio', 'radius'), client: col('cliente', 'client', 'codigo') };
  if (idx.name < 0 || idx.lat < 0 || idx.lon < 0) {
    return { rows: [], errors: ['Faltan columnas: el archivo debe tener nombre, latitud y longitud.'] };
  }
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  lines.slice(1).forEach((line, index) => {
    const number = index + 2;
    const cells = splitLine(line, separator);
    const name = cells[idx.name] ?? '';
    const latitude = toNumber(cells[idx.lat]);
    const longitude = toNumber(cells[idx.lon]);
    const radiusText = idx.radius >= 0 ? cells[idx.radius] : '';
    const radius = radiusText ? toNumber(radiusText) : defaultRadius;
    const clientText = idx.client >= 0 ? cells[idx.client] : '';
    const clienteId = clientText ? Number(clientText) : null;
    if (!name || name.length > 150) errors.push(`Línea ${number}: falta el nombre o pasa de 150 caracteres.`);
    else if (!(latitude >= -90 && latitude <= 90) || !(longitude >= -180 && longitude <= 180) || (latitude === 0 && longitude === 0)) {
      errors.push(`Línea ${number}: coordenadas no válidas.`);
    } else if (!(radius >= 10 && radius <= 20_000)) errors.push(`Línea ${number}: el radio debe estar entre 10 y 20 000 m.`);
    else if (clienteId !== null && !(Number.isSafeInteger(clienteId) && clienteId > 0)) {
      errors.push(`Línea ${number}: el código de cliente debe ser un número.`);
    } else if (kind === 'cliente' && clienteId === null) {
      errors.push(`Línea ${number}: falta el código del cliente del ERP (columna cliente_erp).`);
    } else rows.push({ line: number, name, latitude, longitude, radius, clienteId });
  });
  if (rows.length > MAX_IMPORT_ROWS) errors.unshift(`Se pueden importar hasta ${MAX_IMPORT_ROWS} ubicaciones a la vez.`);
  return { rows, errors };
}
