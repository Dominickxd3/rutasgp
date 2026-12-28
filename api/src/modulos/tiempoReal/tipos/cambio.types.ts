export type TemaCambio = 'geocercas' | 'sedes' | 'estilos' | 'accesos' | 'celulares' | 'pedidos' | 'puntos' | 'checklist';
export type AccionCambio = 'CREAR' | 'MODIFICAR' | 'ACTIVAR' | 'DESACTIVAR' | 'IMPORTAR'
  /** Uno de los clientes de una geocerca compartida, que sigue activa. */
  | 'CLIENTE_ANULADO' | 'CLIENTE_ACTIVADO';

/** Algo que cambió una persona. Las demás webs abiertas lo reciben al momento. */
export interface Cambio {
  tema: TemaCambio;
  /** Solo en geocercas y sedes: las demás pantallas únicamente vuelven a leer sus datos. */
  accion?: AccionCambio;
  id?: string;
  nombre?: string;
  /** Con CLIENTE_ANULADO o CLIENTE_ACTIVADO: de quién se trata. */
  cliente?: string;
  usuario: string | null;
  /** Lo hizo el sistema porque cambió el estado del cliente en el ERP. */
  porErp?: boolean;
  /** Pestaña que hizo el cambio: esa ya lo tiene y no se avisa a sí misma. */
  pestana: string | null;
  fecha: string;
}

export interface LoteCambios {
  /** Se devuelve en la siguiente consulta para seguir desde aquí. */
  cursor: string;
  cambios: Cambio[];
  /** Se perdió el hilo (el servidor se reinició): hay que volver a leer todo. */
  recargar: boolean;
}

export interface PersonaConectada { usuario: string; nombre: string; desde: string; pestanas: number }
