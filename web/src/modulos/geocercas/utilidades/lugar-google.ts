import type { Lugar } from '../tipos/geofence.types';

/** Parte de una dirección de Google (addressComponents). */
export interface ParteDireccion { longText: string | null; types: string[] }

/** «Provincia de Lima», «Callao Region» → «Lima», «Callao». */
const limpio = (texto: string | null | undefined): string | null =>
  texto?.replace(/^(provincia|departamento|regi[oó]n|gobierno regional|municipalidad metropolitana|distrito) (de |del )?/i, '')
    .replace(/ (region|province|district)$/i, '').trim().slice(0, 60) || null;

/** Departamento, provincia y distrito de un resultado; lo que Google no da queda vacío. */
export function lugarDeGoogle(partes: readonly ParteDireccion[]): Lugar {
  const buscar = (...tipos: string[]) => {
    for (const tipo of tipos) {
      const parte = partes.find((item) => item.types.includes(tipo));
      if (parte?.longText) return limpio(parte.longText);
    }
    return null;
  };
  return {
    departamento: buscar('administrative_area_level_1'),
    provincia: buscar('administrative_area_level_2'),
    distrito: buscar('administrative_area_level_3', 'locality', 'sublocality_level_1'),
  };
}
