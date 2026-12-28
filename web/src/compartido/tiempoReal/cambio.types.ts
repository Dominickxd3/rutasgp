export type TemaCambio = 'geocercas' | 'sedes' | 'estilos' | 'accesos' | 'celulares' | 'pedidos' | 'puntos' | 'checklist';

/** Algo que cambió otra persona (o el sistema) y que esta web debe volver a leer. */
export interface Cambio {
  tema: TemaCambio;
  accion?: 'CREAR' | 'MODIFICAR' | 'ACTIVAR' | 'DESACTIVAR' | 'IMPORTAR' | 'CLIENTE_ANULADO' | 'CLIENTE_ACTIVADO';
  id?: string;
  nombre?: string;
  /** Con CLIENTE_ANULADO o CLIENTE_ACTIVADO: de quién se trata. */
  cliente?: string;
  usuario: string | null;
  /** Lo hizo el sistema porque cambió el estado del cliente en el ERP. */
  porErp?: boolean;
  pestana: string | null;
  fecha: string;
}
