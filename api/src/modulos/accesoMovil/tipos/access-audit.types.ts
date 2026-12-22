export type AccionAcceso =
  | 'SOLICITUD' | 'APROBADA' | 'RECHAZADA' | 'PENDIENTE' | 'ROL' | 'LIBERADA' | 'INGRESO' | 'INGRESO_RECHAZADO' | 'SALIDA'
  | 'CELULAR_RETIRADO' | 'CELULAR_REACTIVADO';

/** Quién hace un cambio desde la web y desde qué IP. */
export interface AutorCambio { usuario: string | null; ip: string | null }

/** Punto desde el que se ingresó. */
export interface UbicacionAcceso {
  latitude: number;
  longitude: number;
  /** Margen de error; null si la fuente no lo informa. */
  accuracyM: number | null;
  source: 'NAVEGADOR' | 'GPS_CELULAR';
  /** Cuándo se tomó: el GPS del celular puede ser de unos minutos antes o después. */
  at: string;
}

export interface EventoAcceso {
  id: number;
  at: string;
  action: AccionAcceso;
  /** null = celular sin cuenta vinculada. */
  account: string | null;
  name: string | null;
  /** Desde dónde pidió entrar o entró; null = decisión de un administrador o no consta. */
  origin: 'APP' | 'WEB' | null;
  deviceId: string | null;
  deviceModel: string | null;
  role: string | null;
  detail: string | null;
  /** Administrador que decidió; null si fue la propia persona o no quedó registrado. */
  by: string | null;
  ip: string | null;
  /** null = no se compartió o no consta. */
  location: UbicacionAcceso | null;
}

export interface AuditoriaAccesos {
  /** false = falta la tabla: solo se conoce la solicitud y la última decisión de cada cuenta. */
  recording: boolean;
  events: EventoAcceso[];
  total: number;
  /** Para pedir los anteriores (?before=); null si no hay más. */
  nextBefore: number | null;
}
