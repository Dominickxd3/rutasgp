/** Categorías de ubicación con color propio en el mapa (Estilos del mapa). */
export const MAP_STYLE_CATEGORIES = ['principal', 'directo', 'tercero', 'sede', 'zona', 'sin_clasificar'] as const;

export type MapStyleCategory = (typeof MAP_STYLE_CATEGORIES)[number];

/** Clasificación de un cliente (del ERP o, si no está vinculado, manual). */
export type CustomerClassification = 'principal' | 'directo' | 'tercero';

/** Colores predeterminados: se usan mientras nadie los cambie (o sin el script 030). */
export const DEFAULT_MAP_STYLES: Record<MapStyleCategory, string> = {
  principal: '#9333EA',
  directo: '#16A34A',
  tercero: '#EA580C',
  sede: '#2563EB',
  zona: '#0D9488',
  sin_clasificar: '#64748B',
};

/** dbo.ERP_Clientes.tipo_cliente_codigo (tabla 210 del ERP). */
const ERP_CLASSIFICATION: Record<string, CustomerClassification> = {
  '210001': 'directo',
  '210002': 'tercero',
  '210003': 'principal',
};

export function erpClassification(code: string | null | undefined): CustomerClassification | null {
  return code ? ERP_CLASSIFICATION[code.trim()] ?? null : null;
}

export function isMapStyleCategory(value: unknown): value is MapStyleCategory {
  return typeof value === 'string' && (MAP_STYLE_CATEGORIES as readonly string[]).includes(value);
}

export function isCustomerClassification(value: unknown): value is CustomerClassification {
  return value === 'principal' || value === 'directo' || value === 'tercero';
}

/** Valor en la base (mayúsculas, como en las demás tablas GPS_). */
export const toDbCategory = (category: MapStyleCategory | CustomerClassification): string => category.toUpperCase();

export function fromDbCategory(value: string | null | undefined): MapStyleCategory | null {
  const category = value?.trim().toLowerCase();
  return isMapStyleCategory(category) ? category : null;
}

export function normalizeHex(value: unknown): string | null {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim().toUpperCase() : null;
}

/** Une los guardados con los predeterminados (una categoría sin fila usa el suyo). */
export function mergeStyles(rows: Array<{ categoria: string; color: string }>): Record<MapStyleCategory, string> {
  const styles = { ...DEFAULT_MAP_STYLES };
  for (const row of rows) {
    const category = fromDbCategory(row.categoria);
    const color = normalizeHex(row.color);
    if (category && color) styles[category] = color;
  }
  return styles;
}
