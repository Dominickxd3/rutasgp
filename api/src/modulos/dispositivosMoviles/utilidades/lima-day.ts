/** Perú no tiene horario de verano: Lima es siempre UTC-5. */
const LIMA_OFFSET_HOURS = 5;

/** Inicio del día de hoy en Lima (00:00 hora local), expresado en UTC. */
export function limaTodayStart(now: Date): Date {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), LIMA_OFFSET_HOURS));
  if (start.getTime() > now.getTime()) start.setUTCDate(start.getUTCDate() - 1);
  return start;
}
