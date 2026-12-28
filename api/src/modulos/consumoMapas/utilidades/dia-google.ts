const DIA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
const HORA_MS = 3_600_000;

/** Google renueva sus cuotas a la medianoche del Pacífico, no a la de Lima. */
export const diaGoogle = (fecha: Date): string => DIA.format(fecha);

/** Cuándo empieza el siguiente día de Google. */
export function renuevaEn(ahora: Date): Date {
  const hoy = diaGoogle(ahora);
  let hora = new Date((Math.floor(ahora.getTime() / HORA_MS) + 1) * HORA_MS);
  while (diaGoogle(hora) === hoy) hora = new Date(hora.getTime() + HORA_MS);
  return hora;
}
