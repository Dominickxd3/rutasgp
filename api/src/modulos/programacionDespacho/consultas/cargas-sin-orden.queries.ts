/** Cuánto puede llevar pedidos un camión sin orden de despacho antes de avisar. */
export const ESPERA_MIN = 30;

/**
 * Pedidos que cumplieron la espera a bordo sin orden. Sale del historial de cargas y órdenes, que no se borra:
 * el mismo aviso se vuelve a ver en cualquier fecha. Lee un día antes para juntar siempre igual las cargas seguidas.
 */
export const CARGAS_SIN_ORDEN = `
  WITH cargas AS (
    SELECT h.id_pedido_erp AS pedido, h.id_vehiculo_nuevo AS vehiculo, h.fecha_utc AS desde, DATEADD(minute, ${ESPERA_MIN}, h.fecha_utc) AS limite
    FROM dbo.Distribucion_CargaPedidoHistorial h
    WHERE h.id_vehiculo_nuevo IS NOT NULL AND h.fecha_utc >= DATEADD(day, -1, @from) AND h.fecha_utc <= DATEADD(minute, -${ESPERA_MIN}, @to)
  )
  SELECT c.vehiculo AS vehicleId, CONVERT(varchar(40), v.id_unidad_proveedor) AS unitId, RTRIM(v.placa) AS plate, c.pedido AS orderId,
    c.desde AS since, o.creada_utc AS orderedAt,
    CONVERT(bit, CASE WHEN o.creada_utc IS NULL AND p.id_vehiculo = c.vehiculo THEN 1 ELSE 0 END) AS waiting
  FROM cargas c
  JOIN dbo.Vehiculos v ON v.id_vehiculo = c.vehiculo
  LEFT JOIN dbo.Distribucion_CargaPedido p ON p.id_pedido_erp = c.pedido
  OUTER APPLY (
    SELECT MIN(d.creada_utc) AS creada_utc FROM dbo.Distribucion_DespachoPedido dp
    JOIN dbo.Distribucion_Despacho d ON d.id_despacho = dp.id_despacho
    WHERE dp.id_pedido_erp = c.pedido AND d.id_vehiculo = c.vehiculo AND d.creada_utc >= c.desde
  ) o
  WHERE (o.creada_utc IS NULL OR o.creada_utc > c.limite)
    -- Llegó por trasbordo a un camión que ya tenía su orden
    AND NOT EXISTS (SELECT 1 FROM dbo.Distribucion_DespachoPedido y JOIN dbo.Distribucion_Despacho z ON z.id_despacho = y.id_despacho
      WHERE y.id_pedido_erp = c.pedido AND z.id_vehiculo = c.vehiculo AND z.creada_utc < c.desde AND (z.reabierta_utc IS NULL OR z.reabierta_utc > c.desde))
    AND NOT EXISTS (SELECT 1 FROM dbo.Distribucion_CargaPedidoHistorial x
      WHERE x.id_pedido_erp = c.pedido AND x.fecha_utc > c.desde AND x.fecha_utc <= c.limite);`;
