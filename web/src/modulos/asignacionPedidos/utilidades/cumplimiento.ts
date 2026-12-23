import type { Exit } from '../tipos/schedule.types';

/** Hasta aquí todavía cuenta como a tiempo. */
export const TOLERANCIA_MIN = 5;
/** Un camión puede salir antes de su hora; más temprano que esto fue otro viaje. */
const ANTICIPO_MIN = 120;

export type Cumplimiento = { exit: string | null; label: string; tone: 'ok' | 'late' | 'neutral' };

const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
const DIA = 24 * 60;
const dos = (valor: number) => String(valor).padStart(2, '0');

const aHora = (minuto: number) => `${dos(Math.floor(minuto / 60) % 24)}:${dos(minuto % 60)}`;

function duracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  return `${Math.floor(minutos / 60)} h${minutos % 60 ? ` ${minutos % 60} min` : ''}`;
}

/**
 * Compara la hora programada con la primera salida de planta que detectó el GPS para ese
 * viaje. `date` es el día en Lima (UTC−5, sin horario de verano) y `now`, milisegundos.
 */
export function cumplimiento(date: string, time: string, exits: Exit[], now = Date.now()): Cumplimiento {
  const inicio = Date.parse(`${date}T05:00:00Z`);
  const programado = aMinutos(time);
  const actual = Math.floor((now - inicio) / 60_000);
  const salida = exits
    .map(({ at }) => Math.floor((Date.parse(at) - inicio) / 60_000))
    .filter(minuto => minuto >= programado - ANTICIPO_MIN && minuto <= actual)
    .sort((a, b) => a - b)[0];

  if (salida !== undefined) {
    const atraso = salida - programado;
    return {
      exit: aHora(salida),
      ...(atraso > TOLERANCIA_MIN ? { label: `${duracion(atraso)} tarde`, tone: 'late' } as const : { label: 'A tiempo', tone: 'ok' } as const),
    };
  }
  if (actual >= DIA) return { exit: null, label: 'Sin salida', tone: 'neutral' };
  if (actual - programado > TOLERANCIA_MIN) return { exit: null, label: `No sale · ${duracion(actual - programado)}`, tone: 'late' };
  return { exit: null, label: 'Programado', tone: 'neutral' };
}

/**
 * Reparte las salidas y regresos de un camión entre sus viajes del día: a cada viaje le toca lo que
 * ocurre desde un poco antes de su hora hasta un poco antes del siguiente. Un regreso cuenta para el
 * viaje en curso hasta que el camión vuelve a salir en el siguiente. `times` va en orden.
 */
export function porViaje(date: string, times: string[], exits: Exit[], entries: Exit[]): Array<{ exits: Exit[]; entries: Exit[] }> {
  const minuto = ({ at }: Exit) => (Date.parse(at) - Date.parse(`${date}T05:00:00Z`)) / 60_000;
  const horas = times.map(aMinutos);
  const inicios = horas.map((hora, i) => i === 0 ? -Infinity : hora - Math.min(ANTICIPO_MIN, (hora - horas[i - 1]) / 2));
  const salidas = inicios.map((desde, i) => exits.filter(item => minuto(item) >= desde && minuto(item) < (inicios[i + 1] ?? Infinity)));
  const primera = salidas.map(lista => Math.min(...lista.map(minuto)));
  return salidas.map((lista, i) => {
    const siguiente = Math.min(...primera.slice(i + 1));
    return { exits: lista, entries: entries.filter(item => minuto(item) > primera[i] && minuto(item) < siguiente) };
  });
}

/** Un regreso es una estimación: el tránsito lo mueve más que la salida. */
const TOLERANCIA_RETORNO_MIN = 15;
/** Si vuelve a salir antes de esto solo pasó por planta: el viaje no había terminado. */
const PASO_MIN = 30;

export type Retorno = { entry: string | null; label: string | null; tone: Cumplimiento['tone'] };

/** Primer regreso a planta después de la salida real, comparado con la hora estimada (si la hay). */
export function retorno(date: string, time: string, estimate: string | null, exits: Exit[], entries: Exit[], now = Date.now()): Retorno {
  const { exit } = cumplimiento(date, time, exits, now);
  if (!exit) return { entry: null, label: null, tone: 'neutral' };
  const inicio = Date.parse(`${date}T05:00:00Z`);
  const actual = Math.floor((now - inicio) / 60_000);
  const minutos = (list: Exit[]) => list.map(({ at }) => Math.floor((Date.parse(at) - inicio) / 60_000)).sort((a, b) => a - b);
  const salida = aMinutos(exit);
  const salidas = minutos(exits);
  const regreso = minutos(entries).find(minuto => minuto > salida && minuto <= actual
    && !salidas.some(otra => otra >= minuto && otra - minuto < PASO_MIN));
  // Igual o antes de la salida programada: regresa al día siguiente
  const previsto = estimate === null ? null : aMinutos(estimate) + (estimate <= time ? DIA : 0);

  if (regreso !== undefined) {
    if (previsto === null) return { entry: aHora(regreso), label: null, tone: 'neutral' };
    const atraso = regreso - previsto;
    return atraso > TOLERANCIA_RETORNO_MIN ? { entry: aHora(regreso), label: `${duracion(atraso)} tarde`, tone: 'late' }
      : { entry: aHora(regreso), label: 'A tiempo', tone: 'ok' };
  }
  if (actual >= DIA + 12 * 60) return { entry: null, label: 'Sin registro', tone: 'neutral' };
  if (previsto !== null && actual - previsto > TOLERANCIA_RETORNO_MIN) return { entry: null, label: `Demora ${duracion(actual - previsto)}`, tone: 'late' };
  return { entry: null, label: 'En ruta', tone: 'neutral' };
}

/** Duración prevista del viaje y día en que termina; igual que en la base, una hora anterior a la salida es del día siguiente. */
export function viajePrevisto(date: string, time: string, back: string): { returnDate: string; duration: string } | null {
  if (!time || !back || time === back) return null;
  const nextDay = back < time;
  return {
    returnDate: new Date(Date.parse(`${date}T00:00:00Z`) + (nextDay ? DIA * 60_000 : 0)).toISOString().slice(0, 10),
    duration: duracion(aMinutos(back) - aMinutos(time) + (nextDay ? DIA : 0)),
  };
}
