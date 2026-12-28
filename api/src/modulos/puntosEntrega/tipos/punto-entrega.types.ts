/** Un punto activo que registró el vendedor en GP Comercial. */
export interface PuntoCliente {
  id: number; clientId: number; name: string; address: string | null; district: string | null;
  reference: string | null; schedule: string | null; latitude: number | null; longitude: number | null;
  /** Solo los VALIDADO, aprobados por el jefe, se usan para repartir. */
  status: string;
  /** Código del local en el ERP; null = nadie lo indicó. */
  localCode: string | null;
}

/** Lo que el pedido dice en el ERP sobre su lugar de entrega. */
export interface PedidoLugar {
  orderId: number; clientId: number | null; localCode: string | null;
  /** Cuántos locales tiene registrados el cliente en el ERP. */
  clientLocals: number;
}

export type EstadoPuntoPedido = 'LISTO' | 'ELEGIR' | 'POR_APROBAR' | 'FALTA_UBICAR';

export interface PuntoResuelto {
  status: EstadoPuntoPedido;
  /** true = lo eligió una persona; false = salió del propio pedido. */
  chosen: boolean;
  point: PuntoCliente | null;
}

export interface FilaLugarErp {
  id_pvt: number; id_analit: number | null; local: string | null; locales: number;
  direccion: string | null; distrito: string | null; observacion: string | null;
}
/** Dónde se entrega un pedido, para la web. */
export interface LugarPedido extends PuntoResuelto, PedidoLugar {
  /** Dirección escrita en el ERP: se muestra mientras no haya un punto aprobado. */
  address: string | null; district: string | null; notes: string | null;
  /** Puntos activos del cliente en GP Comercial, aprobados o no. */
  clientPoints: number;
}
