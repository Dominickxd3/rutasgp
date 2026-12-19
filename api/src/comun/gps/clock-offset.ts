const TOLERANCE_SECONDS = 300;
const ZONE_STEP_SECONDS = 15 * 60;

/**
 * Minutos que el reloj de un GPS va por delante de la recepción, o 0 si es correcto.
 *
 * Una lectura no puede recibirse antes de ocurrir, así que un adelanto es un reloj
 * mal configurado. Solo se corrige si coincide con una zona horaria (múltiplos de
 * 15 min): cualquier otro valor no tiene explicación conocida y no se toca. Un
 * retraso tampoco se corrige, porque puede ser un envío tardío legítimo.
 * Caso real: D2E-770, 8 h adelantado en todas sus lecturas desde octubre de 2026.
 */
export function clockAheadMinutes(aheadSeconds: number | null | undefined): number {
  if (aheadSeconds == null || aheadSeconds <= TOLERANCE_SECONDS) return 0;
  const zone = Math.round(aheadSeconds / ZONE_STEP_SECONDS) * ZONE_STEP_SECONDS;
  return zone > 0 && Math.abs(aheadSeconds - zone) <= TOLERANCE_SECONDS ? zone / 60 : 0;
}

export function shiftMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}
