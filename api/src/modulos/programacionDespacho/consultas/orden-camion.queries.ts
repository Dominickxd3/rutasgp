export const ORDENES_LISTAS = `
  SELECT CASE WHEN OBJECT_ID('dbo.Distribucion_Despacho', 'U') IS NOT NULL
    AND OBJECT_ID('dbo.Distribucion_DespachoPedido', 'U') IS NOT NULL THEN 1 ELSE 0 END AS listas`;

export const LEER_ORDENES = `
  SELECT id_despacho, anio, correlativo, id_vehiculo, id_salida, creada_por, creada_utc
  FROM dbo.Distribucion_Despacho WHERE fecha_despacho = @fecha AND vigente = 1 ORDER BY correlativo;
  SELECT p.id_despacho, p.id_pedido_erp
  FROM dbo.Distribucion_DespachoPedido p JOIN dbo.Distribucion_Despacho o ON o.id_despacho = p.id_despacho
  WHERE o.fecha_despacho = @fecha AND o.vigente = 1 AND p.vigente = 1;`;

/**
 * Una orden por cada salida elegida, cada una con su número y los pedidos que vio quien la genera.
 * Todo o nada: si un pedido ya no está en ese camión, o una salida cambió, no se genera ninguna.
 */
export const GENERAR_ORDENES = `
  SET NOCOUNT ON; SET XACT_ABORT ON;
  DECLARE @c TABLE (salida int PRIMARY KEY, vehiculo int NOT NULL);
  DECLARE @p TABLE (pedido int PRIMARY KEY, salida int NOT NULL);
  DECLARE @nuevas TABLE (id int PRIMARY KEY, salida int NOT NULL, anio int NOT NULL, correlativo int NOT NULL);
  INSERT @c SELECT x.value('@s', 'int'), x.value('@v', 'int') FROM @camiones.nodes('/camiones/c') t(x);
  INSERT @p SELECT x.value('.', 'int'), x.value('../@s', 'int') FROM @camiones.nodes('/camiones/c/p') t(x);
  BEGIN TRANSACTION;
  -- Primero el número: dos personas a la vez esperan su turno en lugar de repetirlo
  DECLARE @ultimo int = (SELECT ISNULL(MAX(correlativo), 0)
    FROM dbo.Distribucion_Despacho WITH (TABLOCKX, HOLDLOCK) WHERE anio = YEAR(@fecha));
  IF EXISTS (SELECT 1 FROM @c c WHERE NOT EXISTS (
      SELECT 1 FROM dbo.Distribucion_SalidaProgramada s WITH (UPDLOCK, HOLDLOCK)
      JOIN dbo.Distribucion_OrdenDespacho d ON d.id_orden = s.id_orden AND d.fecha_despacho = @fecha
      WHERE s.id_salida = c.salida AND s.id_vehiculo = c.vehiculo AND s.vigente = 1))
    THROW 50942, 'Esa salida ya fue cambiada.', 1;
  IF EXISTS (SELECT 1 FROM @c c JOIN dbo.Distribucion_Despacho x ON x.id_salida = c.salida AND x.vigente = 1)
    THROW 50944, 'La salida ya tiene orden.', 1;
  IF EXISTS (SELECT 1 FROM @p p JOIN @c c ON c.salida = p.salida WHERE NOT EXISTS (
      SELECT 1 FROM dbo.Distribucion_CargaPedido g WITH (UPDLOCK, HOLDLOCK)
      WHERE g.id_pedido_erp = p.pedido AND g.id_vehiculo = c.vehiculo))
    THROW 50945, 'Los pedidos del camión cambiaron.', 1;
  INSERT dbo.Distribucion_Despacho (anio, correlativo, fecha_despacho, id_salida, id_vehiculo, creada_por)
  OUTPUT inserted.id_despacho, inserted.id_salida, inserted.anio, inserted.correlativo INTO @nuevas (id, salida, anio, correlativo)
  SELECT YEAR(@fecha), @ultimo + ROW_NUMBER() OVER (ORDER BY s.hora_programada, s.id_salida), @fecha, c.salida, c.vehiculo, @usuario
  FROM @c c JOIN dbo.Distribucion_SalidaProgramada s ON s.id_salida = c.salida;
  INSERT dbo.Distribucion_DespachoPedido (id_despacho, id_pedido_erp)
  SELECT n.id, p.pedido FROM @p p JOIN @nuevas n ON n.salida = p.salida;
  COMMIT;
  SELECT anio, correlativo FROM @nuevas ORDER BY correlativo;`;

export const REABRIR_ORDEN = `
  SET NOCOUNT ON; SET XACT_ABORT ON;
  BEGIN TRANSACTION;
  UPDATE dbo.Distribucion_Despacho SET vigente = 0, reabierta_por = @usuario, reabierta_utc = SYSUTCDATETIME()
  WHERE id_despacho = @id AND vigente = 1;
  DECLARE @reabiertas int = @@ROWCOUNT;
  UPDATE dbo.Distribucion_DespachoPedido SET vigente = 0 WHERE id_despacho = @id AND vigente = 1;
  COMMIT;
  SELECT @reabiertas AS reabiertas;`;

/** Primero, si alguno de los pedidos ya va en una orden; después, si el camión no tiene ninguna salida abierta. */
export const BUSCAR_CIERRE = `
  SELECT TOP (1) RTRIM(v.placa) AS placa FROM dbo.Distribucion_DespachoPedido p
  JOIN @pedidos.nodes('/pedidos/id') t(x) ON p.id_pedido_erp = x.value('.', 'int')
  JOIN dbo.Distribucion_Despacho o ON o.id_despacho = p.id_despacho
  JOIN dbo.Vehiculos v ON v.id_vehiculo = o.id_vehiculo
  -- Se comprueba también la carga: un pedido que el ERP sacó del camión no debe quedar atado a su orden
  JOIN dbo.Distribucion_CargaPedido g ON g.id_pedido_erp = p.id_pedido_erp AND g.id_vehiculo = o.id_vehiculo
  WHERE p.vigente = 1;
  SELECT TOP (1) RTRIM(v.placa) AS placa FROM dbo.Distribucion_Despacho o
  JOIN dbo.Vehiculos v ON v.id_vehiculo = o.id_vehiculo
  WHERE o.vigente = 1 AND o.id_vehiculo = @vehiculo AND o.fecha_despacho = @fecha AND NOT EXISTS (
    SELECT 1 FROM dbo.Distribucion_SalidaProgramada s
    JOIN dbo.Distribucion_OrdenDespacho d ON d.id_orden = s.id_orden AND d.fecha_despacho = @fecha
    WHERE s.id_vehiculo = o.id_vehiculo AND s.vigente = 1
      AND NOT EXISTS (SELECT 1 FROM dbo.Distribucion_Despacho otra WHERE otra.id_salida = s.id_salida AND otra.vigente = 1));`;
