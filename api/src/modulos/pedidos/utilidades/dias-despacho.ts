const LIMA_MS = 5 * 60 * 60_000;

/** Fecha de hoy en Perú, AAAA-MM-DD. */
export const hoyEnLima = (ahora = Date.now()) => new Date(ahora - LIMA_MS).toISOString().slice(0, 10);
