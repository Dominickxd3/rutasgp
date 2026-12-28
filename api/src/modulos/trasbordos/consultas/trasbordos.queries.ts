import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';

export const TRASBORDOS_LISTOS = `
  SELECT CASE WHEN OBJECT_ID('dbo.Distribucion_Trasbordo', 'U') IS NOT NULL AND OBJECT_ID('dbo.Distribucion_TrasbordoPedido', 'U') IS NOT NULL
    AND OBJECT_ID('dbo.Distribucion_TrasbordoFoto', 'U') IS NOT NULL AND OBJECT_ID('dbo.Distribucion_PedidoTrasbordo', 'U') IS NOT NULL
    THEN 1 ELSE 0 END AS listos`;

/** Ya lo recibió el cliente, entero o en parte: no puede pasar a otro vehículo. SQL Server 2014 no lee JSON. */
const ENTREGADO = (pedido: string) => `EXISTS (SELECT 1 FROM dbo.GPS_EntregasMoviles e WHERE e.destino_id = N'ped-' + CONVERT(nvarchar(12), ${pedido})
  AND (e.datos_json LIKE N'%"result":"COMPLETA"%' OR e.datos_json LIKE N'%"result":"PARCIAL"%'))`;
/** Lo recibió un vehículo de fuera: el pedido terminó ahí. */
const FUERA = (pedido: string) => `EXISTS (SELECT 1 FROM dbo.Distribucion_TrasbordoPedido x JOIN dbo.Distribucion_Trasbordo y ON y.id_trasbordo = x.id_trasbordo
  WHERE x.id_pedido_erp = ${pedido} AND y.tipo <> 'PROPIO' AND y.anulado_utc IS NULL)`;

/**
 * Pasa los pedidos de una orden de despacho a otro vehículo. Las dos órdenes conservan su número y no se reabren.
 * Todo o nada: si un pedido ya se entregó o ya no está en esa orden, no cambia ninguno.
 */
export const REGISTRAR = `
  SET NOCOUNT ON; SET XACT_ABORT ON;
  DECLARE @p TABLE (pedido int PRIMARY KEY, numero nvarchar(30), cliente nvarchar(200), zona nvarchar(120));
  DECLARE @ahora datetime2(3) = SYSUTCDATETIME();
  INSERT @p SELECT x.value('@id', 'int'), NULLIF(x.value('@n', 'nvarchar(30)'), N''), NULLIF(x.value('@c', 'nvarchar(200)'), N''), NULLIF(x.value('@z', 'nvarchar(120)'), N'')
  FROM @pedidos.nodes('/pedidos/p') t(x);
  BEGIN TRANSACTION;
  -- El mismo turno que usan las órdenes: nadie genera ni pasa pedidos a la vez
  DECLARE @ultimo int = (SELECT ISNULL(MAX(correlativo), 0) FROM dbo.Distribucion_Despacho WITH (TABLOCKX, HOLDLOCK) WHERE anio = YEAR(@fecha));
  DECLARE @vo int, @co nvarchar(200), @ao nvarchar(200), @vd int, @cd nvarchar(200), @ad nvarchar(200);
  SELECT @vo = d.id_vehiculo, @co = s.chofer, @ao = s.auxiliar FROM dbo.Distribucion_Despacho d
  JOIN dbo.Distribucion_SalidaProgramada s ON s.id_salida = d.id_salida WHERE d.id_despacho = @origen AND d.vigente = 1 AND d.fecha_despacho = @fecha;
  IF @vo IS NULL THROW 50951, 'La orden de origen ya no está vigente.', 1;
  IF EXISTS (SELECT 1 FROM @p p WHERE NOT EXISTS (SELECT 1 FROM dbo.Distribucion_DespachoPedido g WITH (UPDLOCK, HOLDLOCK)
      JOIN dbo.Distribucion_CargaPedido c WITH (UPDLOCK, HOLDLOCK) ON c.id_pedido_erp = g.id_pedido_erp AND c.id_vehiculo = @vo
      WHERE g.id_despacho = @origen AND g.id_pedido_erp = p.pedido AND g.vigente = 1))
    THROW 50952, 'Un pedido ya no está en esa orden.', 1;
  IF EXISTS (SELECT 1 FROM @p p WHERE ${ENTREGADO('p.pedido')} OR ${FUERA('p.pedido')})
    THROW 50953, 'Un pedido ya se entregó.', 1;
  IF @tipo = 'PROPIO'
  BEGIN
    IF @salida IS NOT NULL
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM dbo.Distribucion_SalidaProgramada s JOIN dbo.Distribucion_OrdenDespacho o ON o.id_orden = s.id_orden AND o.fecha_despacho = @fecha
          WHERE s.id_salida = @salida AND s.vigente = 1)
        OR EXISTS (SELECT 1 FROM dbo.Distribucion_Despacho x WHERE x.id_salida = @salida AND x.vigente = 1)
        THROW 50954, 'La salida del camión que recibe cambió.', 1;
      INSERT dbo.Distribucion_Despacho (anio, correlativo, fecha_despacho, id_salida, id_vehiculo, creada_por)
      SELECT YEAR(@fecha), @ultimo + 1, @fecha, s.id_salida, s.id_vehiculo, @usuario FROM dbo.Distribucion_SalidaProgramada s WHERE s.id_salida = @salida;
      SET @destino = SCOPE_IDENTITY();
    END;
    SELECT @vd = d.id_vehiculo, @cd = s.chofer, @ad = s.auxiliar FROM dbo.Distribucion_Despacho d
    JOIN dbo.Distribucion_SalidaProgramada s ON s.id_salida = d.id_salida WHERE d.id_despacho = @destino AND d.vigente = 1 AND d.fecha_despacho = @fecha;
    IF @vd IS NULL OR @vd = @vo THROW 50954, 'La orden del camión que recibe ya no está vigente.', 1;
    UPDATE g SET vigente = 0 FROM dbo.Distribucion_DespachoPedido g JOIN @p p ON p.pedido = g.id_pedido_erp WHERE g.id_despacho = @origen AND g.vigente = 1;
    UPDATE g SET vigente = 1 FROM dbo.Distribucion_DespachoPedido g JOIN @p p ON p.pedido = g.id_pedido_erp WHERE g.id_despacho = @destino;
    INSERT dbo.Distribucion_DespachoPedido (id_despacho, id_pedido_erp) SELECT @destino, p.pedido FROM @p p
    WHERE NOT EXISTS (SELECT 1 FROM dbo.Distribucion_DespachoPedido g WHERE g.id_despacho = @destino AND g.id_pedido_erp = p.pedido);
    UPDATE c SET id_vehiculo = @vd, usuario = @usuario, fecha_utc = @ahora
    OUTPUT inserted.id_pedido_erp, deleted.id_vehiculo, inserted.id_vehiculo, @usuario, @ahora
    INTO dbo.Distribucion_CargaPedidoHistorial (id_pedido_erp, id_vehiculo_anterior, id_vehiculo_nuevo, usuario, fecha_utc)
    FROM dbo.Distribucion_CargaPedido c JOIN @p p ON p.pedido = c.id_pedido_erp;
  END;
  INSERT dbo.Distribucion_Trasbordo (tipo, motivo, nota, fecha_despacho, ocurrido_utc, id_despacho_origen, id_vehiculo_origen, chofer_origen, auxiliar_origen,
    id_despacho_destino, id_vehiculo_destino, chofer_destino, auxiliar_destino, placa_externa, receptor, documento, agencia, comprobante, registrado_por, registrado_utc)
  VALUES (@tipo, @motivo, @nota, @fecha, ISNULL(@ocurrido, @ahora), @origen, @vo, @co, @ao,
    CASE WHEN @tipo = 'PROPIO' THEN @destino END, @vd, @cd, @ad, @placa, @receptor, @documento, @agencia, @comprobante, @usuario, @ahora);
  DECLARE @id int = SCOPE_IDENTITY();
  INSERT dbo.Distribucion_TrasbordoPedido (id_trasbordo, id_pedido_erp, numero, cliente, zona, peso_neto)
  SELECT @id, p.pedido, p.numero, p.cliente, p.zona, c.peso_confirmado FROM @p p LEFT JOIN dbo.Distribucion_CargaPedido c ON c.id_pedido_erp = p.pedido;
  COMMIT;
  SELECT @id AS id;`;

/** Dónde estaba cada camión a esa hora. Va aparte: si faltara el GPS, el trasbordo igual queda registrado. */
export const GUARDAR_POSICIONES = `
  SET NOCOUNT ON;
  UPDATE t SET latitud_origen = o.latitud, longitud_origen = o.longitud, gps_origen_utc = o.fecha_gps_utc,
    latitud_destino = d.latitud, longitud_destino = d.longitud, gps_destino_utc = d.fecha_gps_utc
  FROM dbo.Distribucion_Trasbordo t
  OUTER APPLY (SELECT TOP (1) p.latitud, p.longitud, p.fecha_gps_utc FROM dbo.GPS_Posiciones p WHERE p.id_vehiculo = t.id_vehiculo_origen
    AND p.fecha_gps_utc BETWEEN DATEADD(minute, -20, t.ocurrido_utc) AND DATEADD(minute, 20, t.ocurrido_utc)
    ORDER BY ABS(DATEDIFF(second, p.fecha_gps_utc, t.ocurrido_utc))) o
  OUTER APPLY (SELECT TOP (1) p.latitud, p.longitud, p.fecha_gps_utc FROM dbo.GPS_Posiciones p WHERE p.id_vehiculo = t.id_vehiculo_destino
    AND p.fecha_gps_utc BETWEEN DATEADD(minute, -20, t.ocurrido_utc) AND DATEADD(minute, 20, t.ocurrido_utc)
    ORDER BY ABS(DATEDIFF(second, p.fecha_gps_utc, t.ocurrido_utc))) d
  WHERE t.id_trasbordo = @id;`;

/** Deshace un trasbordo mal registrado. Entre camiones propios los pedidos vuelven a su orden, si nadie los movió ni entregó después. */
export const ANULAR = `
  SET NOCOUNT ON; SET XACT_ABORT ON;
  BEGIN TRANSACTION;
  DECLARE @turno int = (SELECT ISNULL(MAX(correlativo), 0) FROM dbo.Distribucion_Despacho WITH (TABLOCKX, HOLDLOCK));
  DECLARE @tipo varchar(10), @origen int, @destino int, @vo int, @vd int, @ahora datetime2(3) = SYSUTCDATETIME();
  SELECT @tipo = tipo, @origen = id_despacho_origen, @destino = id_despacho_destino, @vo = id_vehiculo_origen, @vd = id_vehiculo_destino
  FROM dbo.Distribucion_Trasbordo WITH (UPDLOCK, HOLDLOCK) WHERE id_trasbordo = @id AND anulado_utc IS NULL;
  IF @tipo IS NULL THROW 50955, 'Ese trasbordo ya estaba anulado.', 1;
  IF @tipo = 'PROPIO'
  BEGIN
    IF NOT EXISTS (SELECT 1 FROM dbo.Distribucion_Despacho WHERE id_despacho = @origen AND vigente = 1)
      OR EXISTS (SELECT 1 FROM dbo.Distribucion_TrasbordoPedido p WHERE p.id_trasbordo = @id AND (${ENTREGADO('p.id_pedido_erp')} OR ${FUERA('p.id_pedido_erp')}
        OR NOT EXISTS (SELECT 1 FROM dbo.Distribucion_DespachoPedido g JOIN dbo.Distribucion_CargaPedido c ON c.id_pedido_erp = g.id_pedido_erp AND c.id_vehiculo = @vd
          WHERE g.id_despacho = @destino AND g.id_pedido_erp = p.id_pedido_erp AND g.vigente = 1)))
      THROW 50956, 'Los pedidos ya se movieron o se entregaron.', 1;
    UPDATE g SET vigente = 0 FROM dbo.Distribucion_DespachoPedido g JOIN dbo.Distribucion_TrasbordoPedido p ON p.id_pedido_erp = g.id_pedido_erp AND p.id_trasbordo = @id WHERE g.id_despacho = @destino;
    UPDATE g SET vigente = 1 FROM dbo.Distribucion_DespachoPedido g JOIN dbo.Distribucion_TrasbordoPedido p ON p.id_pedido_erp = g.id_pedido_erp AND p.id_trasbordo = @id WHERE g.id_despacho = @origen;
    UPDATE c SET id_vehiculo = @vo, usuario = @usuario, fecha_utc = @ahora
    OUTPUT inserted.id_pedido_erp, deleted.id_vehiculo, inserted.id_vehiculo, @usuario, @ahora
    INTO dbo.Distribucion_CargaPedidoHistorial (id_pedido_erp, id_vehiculo_anterior, id_vehiculo_nuevo, usuario, fecha_utc)
    FROM dbo.Distribucion_CargaPedido c JOIN dbo.Distribucion_TrasbordoPedido p ON p.id_pedido_erp = c.id_pedido_erp AND p.id_trasbordo = @id;
  END;
  UPDATE dbo.Distribucion_Trasbordo SET anulado_por = @usuario, anulado_utc = @ahora, motivo_anulacion = @motivo WHERE id_trasbordo = @id;
  COMMIT;`;

const LEER = (donde: string) => `
  SET NOCOUNT ON;
  DECLARE @t TABLE (id int PRIMARY KEY);
  INSERT @t SELECT t.id_trasbordo FROM dbo.Distribucion_Trasbordo t WHERE ${donde};
  SELECT t.*, CONVERT(char(10), t.fecha_despacho, 23) AS fecha, RTRIM(a.placa) AS placa_origen, RTRIM(b.placa) AS placa_destino,
    CONVERT(varchar(40), a.id_unidad_proveedor) AS unidad, o.anio AS anio_origen, o.correlativo AS correlativo_origen, d.anio AS anio_destino, d.correlativo AS correlativo_destino
  FROM @t i JOIN dbo.Distribucion_Trasbordo t ON t.id_trasbordo = i.id
  JOIN dbo.Vehiculos a ON a.id_vehiculo = t.id_vehiculo_origen
  JOIN dbo.Distribucion_Despacho o ON o.id_despacho = t.id_despacho_origen
  LEFT JOIN dbo.Vehiculos b ON b.id_vehiculo = t.id_vehiculo_destino
  LEFT JOIN dbo.Distribucion_Despacho d ON d.id_despacho = t.id_despacho_destino
  ORDER BY t.ocurrido_utc, t.id_trasbordo;
  SELECT p.id_trasbordo, p.id_pedido_erp, p.numero, p.cliente, p.zona, CONVERT(float, p.peso_neto) AS peso_neto FROM dbo.Distribucion_TrasbordoPedido p JOIN @t i ON i.id = p.id_trasbordo;
  SELECT CONVERT(varchar(36), f.id_foto) AS id_foto, f.id_trasbordo, f.tipo, f.origen, f.subida_por, f.subida_utc, f.tomada_utc, CONVERT(float, f.latitud) AS latitud, CONVERT(float, f.longitud) AS longitud
  FROM dbo.Distribucion_TrasbordoFoto f JOIN @t i ON i.id = f.id_trasbordo ORDER BY f.subida_utc;`;
export const LEER_ENTRE_FECHAS = LEER('t.fecha_despacho >= @desde AND t.fecha_despacho <= @hasta');
export const LEER_UNO = LEER('t.id_trasbordo = @id');
export const LEER_REGISTRADOS = LEER('t.registrado_utc >= @desde AND t.registrado_utc <= @hasta');
/** Los que hizo o recibió un camión hace poco, para sus celulares. */
export const LEER_DEL_CAMION = LEER('t.anulado_utc IS NULL AND t.ocurrido_utc >= @desde AND (t.id_vehiculo_origen = @vehiculo OR t.id_vehiculo_destino = @vehiculo)');

const MARCA = `SELECT m.id_pedido_erp AS orderId, m.destino AS [to], m.agencia AS agency, m.punto_encuentro AS place
  FROM dbo.Distribucion_PedidoTrasbordo m`;
export const LEER_MARCAS = `${MARCA} JOIN @pedidos.nodes('/pedidos/p') t(x) ON m.id_pedido_erp = x.value('@id', 'int') WHERE m.vigente = 1;`;
/** La web las pide sin nombrar los pedidos: cientos de números no entran en una dirección. */
export const LEER_MARCAS_RECIENTES = `${MARCA} WHERE m.vigente = 1 AND m.marcado_utc >= DATEADD(day, -45, SYSUTCDATETIME());`;
export const GUARDAR_MARCAS = `
  SET NOCOUNT ON; SET XACT_ABORT ON;
  BEGIN TRANSACTION;
  UPDATE m SET vigente = 0, cerrado_por = @usuario, cerrado_utc = SYSUTCDATETIME()
  FROM dbo.Distribucion_PedidoTrasbordo m WITH (UPDLOCK, HOLDLOCK) JOIN @pedidos.nodes('/pedidos/p') t(x) ON m.id_pedido_erp = x.value('@id', 'int') WHERE m.vigente = 1;
  INSERT dbo.Distribucion_PedidoTrasbordo (id_pedido_erp, destino, agencia, punto_encuentro, marcado_por)
  SELECT x.value('@id', 'int'), @destino, @agencia, @lugar, @usuario FROM @pedidos.nodes('/pedidos/p') t(x);
  COMMIT;`;

/** Trasbordos de esos pedidos que siguen valiendo, para el celular del camión que hoy los lleva. */
export const LEER_DE_PEDIDOS = `
  SELECT p.id_pedido_erp AS pedido, t.tipo, t.id_vehiculo_destino AS destino, RTRIM(v.placa) AS placa
  FROM dbo.Distribucion_TrasbordoPedido p JOIN @pedidos.nodes('/pedidos/p') n(x) ON p.id_pedido_erp = x.value('@id', 'int')
  JOIN dbo.Distribucion_Trasbordo t ON t.id_trasbordo = p.id_trasbordo JOIN dbo.Vehiculos v ON v.id_vehiculo = t.id_vehiculo_origen
  WHERE t.anulado_utc IS NULL ORDER BY t.ocurrido_utc, t.id_trasbordo;`;

export const POSICIONES = `
  SELECT v.id AS vehiculo, CONVERT(float, g.latitud) AS latitude, CONVERT(float, g.longitud) AS longitude, g.fecha_gps_utc AS at
  FROM (VALUES (@a), (@b)) v(id)
  CROSS APPLY (SELECT TOP (1) p.latitud, p.longitud, p.fecha_gps_utc FROM dbo.GPS_Posiciones p WHERE p.id_vehiculo = v.id
    AND p.fecha_gps_utc BETWEEN DATEADD(minute, -20, @at) AND DATEADD(minute, 20, @at) ORDER BY ABS(DATEDIFF(second, p.fecha_gps_utc, @at))) g;`;

export const GUARDAR_FOTO = `
  INSERT dbo.Distribucion_TrasbordoFoto (id_foto, id_trasbordo, tipo, origen, subida_por, tomada_utc, latitud, longitud)
  SELECT @foto, @id, @tipo, @origen, @usuario, @tomada, @latitud, @longitud
  WHERE NOT EXISTS (SELECT 1 FROM dbo.Distribucion_TrasbordoFoto WITH (UPDLOCK, HOLDLOCK) WHERE id_foto = @foto);`;

/** La primera respuesta vale: el celular puede enviarla dos veces si se corta la señal. */
export const GUARDAR_RECEPCION = `
  UPDATE dbo.Distribucion_Trasbordo SET recibido_conforme = @conforme, recibido_nota = @nota, recibido_por = @usuario, recibido_utc = @recibido
  WHERE id_trasbordo = @id AND recibido_utc IS NULL;`;

export const CAMION_DEL_CELULAR = `
  SELECT id_vehiculo AS id FROM dbo.GPS_DispositivosMoviles WHERE device_id = @celular AND activo = 1 AND id_vehiculo IS NOT NULL;`;

/** Camiones que volvieron a la sede con pedidos marcados para trasbordo y sin nada registrado. */
export const PENDIENTES_AL_VOLVER = `
  SELECT r.id_despacho AS despacho, CONVERT(varchar(40), v.id_unidad_proveedor) AS unidad, RTRIM(v.placa) AS placa, r.at,
    COUNT(*) AS pedidos, MAX(m.destino) AS destino, MAX(h.registrado_utc) AS resuelto, SUM(CASE WHEN h.registrado_utc IS NULL THEN 1 ELSE 0 END) AS faltan
  FROM (
    SELECT d.id_despacho, d.id_vehiculo, (SELECT MIN(e.fecha_gps_utc) FROM dbo.GPS_GeocercaEventos e WHERE e.id_vehiculo = d.id_vehiculo AND e.tipo_evento = 'ENTRADA'
      AND e.estado <> 'DESCARTADO' AND e.fecha_gps_utc > DATEADD(minute, 330 + DATEDIFF(minute, CONVERT(time(0), '00:00'), s.hora_programada), CONVERT(datetime2, d.fecha_despacho))
      AND e.fecha_gps_utc < DATEADD(hour, 53, CONVERT(datetime2, d.fecha_despacho))) AS at
    FROM dbo.Distribucion_Despacho d JOIN dbo.Distribucion_SalidaProgramada s ON s.id_salida = d.id_salida
    WHERE d.vigente = 1 AND d.fecha_despacho >= DATEADD(day, -3, CONVERT(date, @desde)) AND d.fecha_despacho <= CONVERT(date, @hasta)
  ) r
  JOIN dbo.Vehiculos v ON v.id_vehiculo = r.id_vehiculo
  JOIN dbo.Distribucion_DespachoPedido g ON g.id_despacho = r.id_despacho AND g.vigente = 1
  JOIN dbo.Distribucion_PedidoTrasbordo m ON m.id_pedido_erp = g.id_pedido_erp AND m.vigente = 1 AND m.destino <> 'NINGUNO'
  OUTER APPLY (SELECT MIN(t.registrado_utc) AS registrado_utc FROM dbo.Distribucion_TrasbordoPedido p JOIN dbo.Distribucion_Trasbordo t ON t.id_trasbordo = p.id_trasbordo
    WHERE p.id_pedido_erp = g.id_pedido_erp AND t.anulado_utc IS NULL) h
  WHERE r.at >= @desde AND r.at <= @hasta AND (h.registrado_utc IS NULL OR h.registrado_utc > r.at) AND NOT ${ENTREGADO('g.id_pedido_erp')}
  GROUP BY r.id_despacho, v.id_unidad_proveedor, v.placa, r.at;`;

/** Número, cliente y ruta de los pedidos en el ERP (solo SELECT). La ruta sale del mismo lugar que en Asignación. */
export function datosErpQuery(ids: number[]): string {
  if (!ids.length || ids.length > 100 || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647)) throw new Error('Pedidos inválidos.');
  const query = `SELECT p.id_pvt AS id, RTRIM(p.pvt_numero) AS numero, RTRIM(c.Ana_Descri) AS cliente,
      (SELECT MAX(RTRIM(z.tab_descri)) FROM dbGP_2024_GP.dbo.MA001160 z WHERE z.tab_grupo='094'
        AND RTRIM(z.tab_codigo)=RTRIM(COALESCE(CASE WHEN LEFT(e.ruta,3)='094' THEN SUBSTRING(e.ruta,4,3) END, c.cod_ruta))) AS zona
    FROM dbGP_2024_GP.dbo.FA001020 p LEFT JOIN dbGP_2024_GP.dbo.MA001090 c ON c.Id_Analit=p.id_analit
    OUTER APPLY (SELECT CASE WHEN COUNT(DISTINCT NULLIF(RTRIM(a.cod_ruta),''))=1 THEN MAX(NULLIF(RTRIM(a.cod_ruta),'')) END AS ruta
      FROM dbGP_2024_GP.dbo.MA001092 a WHERE a.Id_analit=p.id_analit AND a.Ana_DirCod=p.ana_dircod) e
    WHERE p.emp_codigo='003' AND p.id_pvt IN (${ids.join(',')})`;
  return `SELECT * FROM OPENQUERY(${ERP_LINKED_SERVER}, '${query.replaceAll("'", "''")}')`;
}
