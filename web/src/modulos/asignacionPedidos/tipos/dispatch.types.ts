export type Order = {
  id_pedido: number; numero: string; id_cliente: number;
  /** null = todavía no se pesa. */
  peso_neto: number | null;
  supervisor: string | null; grupo_cliente: string | null; ruta_cliente: string | null;
  cliente_nombre?: string | null; supervisor_nombre?: string | null; grupo_nombre?: string | null;
  ruta_nombre?: string | null; productos?: string | null;
  /** Peso que tenía cuando se cargó al camión; `peso_neto` es el actual del ERP. */
  peso_al_confirmar_carga?: number | null;
  ruta_entrega: string | null; id_vehiculo: number | null; placa: string | null; puede_cargar: boolean;
};
export type Vehicle = { id_vehiculo: number; placa: string; activo: boolean; pedidos_a_bordo: number };
/** Un día que ya tiene pedidos en el ERP. */
export type DispatchDay = { date: string; orders: number; weighed: number };
