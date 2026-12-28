/** Consultas gratis al mes de cada servicio que usa esta web, según la lista de precios de Google. */
export const GRATIS_AL_MES = { MAPA: 10_000, TEXTO: 5_000, CERCANAS: 5_000 } as const;
export type Servicio = keyof typeof GRATIS_AL_MES;
export const SERVICIOS = Object.keys(GRATIS_AL_MES) as Servicio[];

export interface Registro { dia: string; servicio: Servicio; consultas: number; rechazadas: number }
export interface UsoServicio { service: Servicio; today: number; rejectedToday: number; month: number; freeMonth: number }
export interface UsoDia { date: string; total: number; rejected: number; services: Partial<Record<Servicio, number>> }
export interface CambioClave { endsWith: string; by: string; at: string }
export interface Consumo {
  /** false = falta aplicar el script 050. */
  ready: boolean;
  renewsAt: string;
  services: UsoServicio[];
  days: UsoDia[];
  key: { endsWith: string | null; lastChange: CambioClave | null };
}
