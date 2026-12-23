const ENLACES = new Set(['a', 'al', 'con', 'de', 'del', 'e', 'el', 'en', 'la', 'las', 'los', 'o', 'y']);

/** «TRANSBORDOS EN LIMA» → «Transbordos en Lima». El ERP guarda las rutas en mayúsculas. */
export function aTitulo(texto: string): string {
  return texto.trim().toLocaleLowerCase('es').split(/\s+/)
    .map((palabra, indice) => (indice && ENLACES.has(palabra) ? palabra : palabra.charAt(0).toLocaleUpperCase('es') + palabra.slice(1)))
    .join(' ');
}

/**
 * Productos de un pedido, uno por elemento: «CHAN-005 CHANFAINITA 1x1x5 KG» → «CHAN-005 · Chanfainita 1x1x5 kg».
 * Las palabras con números (códigos y medidas) no se tocan.
 */
export function aProductos(texto: string): string[] {
  return texto.split(' · ').map((parte) => {
    const [, codigo, nombre] = /^([A-Z]{2,}-\d+)\s+(.+)$/.exec(parte.trim()) ?? [null, '', parte.trim()];
    const limpio = nombre.split(/\s+/).map((palabra) => (/\d/.test(palabra) ? palabra : palabra.toLocaleLowerCase('es'))).join(' ');
    const frase = limpio.charAt(0).toLocaleUpperCase('es') + limpio.slice(1);
    return codigo ? codigo + ' · ' + frase : frase;
  }).filter(Boolean);
}

/** Suma o resta días a una fecha AAAA-MM-DD. */
export function moverDia(fecha: string, dias: number): string {
  const dia = new Date(fecha + 'T12:00:00Z');
  if (Number.isNaN(dia.getTime())) return fecha;
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

/** Hasta cuántos días después se puede planificar. */
export const DIAS_ADELANTE = 30;
/** Lunes de la semana de una fecha AAAA-MM-DD. */
export const lunesDe = (fecha: string) => moverDia(fecha, -((new Date(fecha + 'T12:00:00Z').getUTCDay() + 6) % 7));
/** Fecha de hoy en Perú, AAAA-MM-DD. */
export const hoyEnLima = (ahora = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima' }).format(ahora);
/** Último día que se puede preparar. */
export const ultimoDia = () => moverDia(hoyEnLima(), DIAS_ADELANTE);
