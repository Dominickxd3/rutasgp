import type { Lugar } from '../tipos/geofence.types';
import { lugarDeGoogle, type ParteDireccion } from './lugar-google';

export interface DireccionCercana { address: string; lugar: Lugar }

const parte = (partes: readonly ParteDireccion[], tipo: string): string | null =>
  partes.find((item) => item.types.includes(tipo))?.longText?.trim() || null;

/**
 * Dirección de un punto a partir de los lugares de Google que lo rodean, del más cercano al más
 * lejano. El número es de un vecino, por eso se escribe «cerca del»; nunca como si fuera el exacto.
 */
export function direccionCercana(lugares: readonly (readonly ParteDireccion[])[]): DireccionCercana | null {
  const conCalle = lugares.find((partes) => parte(partes, 'route'));
  if (!conCalle) return null;
  const calle = parte(conCalle, 'route');
  const numero = lugares.filter((partes) => parte(partes, 'route') === calle)
    .map((partes) => parte(partes, 'street_number')).find((texto) => texto && /^\d+$/.test(texto));
  // Algún negocio trae mal su distrito («Interior»): vale el que más se repite alrededor
  const votos = new Map<string, { veces: number; lugar: Lugar }>();
  for (const partes of lugares) {
    const lugar = lugarDeGoogle(partes);
    if (!lugar.distrito) continue;
    const clave = lugar.distrito.toLowerCase();
    votos.set(clave, { veces: (votos.get(clave)?.veces ?? 0) + 1, lugar: votos.get(clave)?.lugar ?? lugar });
  }
  const lugar = [...votos.values()].sort((a, b) => b.veces - a.veces)[0]?.lugar ?? lugarDeGoogle(conCalle);
  return {
    address: [calle, numero && `cerca del ${numero}`, lugar.distrito].filter(Boolean).join(', ').slice(0, 250),
    lugar,
  };
}
