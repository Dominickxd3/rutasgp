export const TABLAS_LISTAS = `
  SELECT CASE WHEN OBJECT_ID('dbo.Distribucion_OrdenDespacho', 'U') IS NOT NULL
    AND OBJECT_ID('dbo.Distribucion_SalidaProgramada', 'U') IS NOT NULL THEN 1 ELSE 0 END AS listas,
    CASE WHEN COL_LENGTH('dbo.Distribucion_SalidaProgramada', 'hora_retorno') IS NOT NULL THEN 1 ELSE 0 END AS retorno,
    CASE WHEN EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.Distribucion_SalidaProgramada', 'U')
      AND name = 'UX_Distribucion_SalidaProgramada_Viaje') THEN 1 ELSE 0 END AS viajes`;

/** Sin la columna del script 043 todo funciona igual, solo que sin hora de regreso. */
export const leerOrden = (retorno: boolean) => `
  SELECT anio, correlativo, estado, creada_por, confirmada_por
  FROM dbo.Distribucion_OrdenDespacho WHERE fecha_despacho = @fecha;
  SELECT s.id_salida, s.id_vehiculo, RTRIM(v.placa) AS placa, CONVERT(char(5), s.hora_programada, 108) AS hora,
    ${retorno ? 'CONVERT(char(5), s.hora_retorno, 108)' : 'CONVERT(char(5), NULL)'} AS retorno, s.id_chofer, s.chofer, s.id_auxiliar, s.auxiliar
  FROM dbo.Distribucion_SalidaProgramada s
  JOIN dbo.Distribucion_OrdenDespacho o ON o.id_orden = s.id_orden
  JOIN dbo.Vehiculos v ON v.id_vehiculo = s.id_vehiculo
  WHERE o.fecha_despacho = @fecha AND s.vigente = 1
  ORDER BY s.hora_programada, v.placa;`;

/**
 * Salidas de planta del día y regresos hasta el mediodía siguiente.
 * Si el reloj del GPS está adelantado vale la hora en que llegó la posición, igual que en Notificaciones.
 */
export const LEER_MOVIMIENTOS = `
  SELECT id_vehiculo, tipo, at FROM (
    SELECT e.id_vehiculo, e.tipo_evento AS tipo, CASE WHEN p.fecha_recepcion_utc < DATEADD(minute, -10, e.fecha_gps_utc)
      THEN p.fecha_recepcion_utc ELSE e.fecha_gps_utc END AS at
    FROM dbo.GPS_GeocercaEventos e
    JOIN dbo.Vehiculos v ON v.id_vehiculo = e.id_vehiculo
    LEFT JOIN dbo.GPS_Posiciones p ON p.id_posicion = e.id_posicion
    WHERE e.tipo_evento IN ('SALIDA', 'ENTRADA') AND e.estado <> 'DESCARTADO' AND v.placa NOT LIKE 'CEL-%'
      AND e.fecha_gps_utc >= DATEADD(hour, 5, CONVERT(datetime2, @fecha))
      AND e.fecha_gps_utc < DATEADD(hour, 55, CONVERT(datetime2, @fecha))
  ) movimientos
  WHERE at < DATEADD(hour, CASE tipo WHEN 'SALIDA' THEN 29 ELSE 41 END, CONVERT(datetime2, @fecha)) ORDER BY at;`;

/**
 * Últimas 60 salidas programadas de un camión y sus movimientos de planta.
 * El retorno real no se copia: sale de los eventos de geocerca, que nunca se borran.
 */
export const leerHistorial = (retorno: boolean) => `
  SET NOCOUNT ON;
  DECLARE @viajes TABLE (fecha date, hora char(5), retorno char(5), chofer nvarchar(200), auxiliar nvarchar(200));
  INSERT @viajes
  SELECT TOP (60) o.fecha_despacho, CONVERT(char(5), s.hora_programada, 108),
    ${retorno ? 'CONVERT(char(5), s.hora_retorno, 108)' : 'NULL'}, s.chofer, s.auxiliar
  FROM dbo.Distribucion_SalidaProgramada s
  JOIN dbo.Distribucion_OrdenDespacho o ON o.id_orden = s.id_orden
  WHERE s.id_vehiculo = @vehiculo AND s.vigente = 1
  ORDER BY o.fecha_despacho DESC, s.hora_programada DESC;
  SELECT CONVERT(char(10), fecha, 23) AS fecha, hora, retorno, chofer, auxiliar FROM @viajes ORDER BY fecha DESC, hora DESC;
  DECLARE @desde datetime2 = (SELECT DATEADD(hour, 5, CONVERT(datetime2, MIN(fecha))) FROM @viajes);
  DECLARE @hasta datetime2 = (SELECT DATEADD(hour, 55, CONVERT(datetime2, MAX(fecha))) FROM @viajes);
  SELECT e.tipo_evento AS tipo, CASE WHEN p.fecha_recepcion_utc < DATEADD(minute, -10, e.fecha_gps_utc)
    THEN p.fecha_recepcion_utc ELSE e.fecha_gps_utc END AS at
  FROM dbo.GPS_GeocercaEventos e
  LEFT JOIN dbo.GPS_Posiciones p ON p.id_posicion = e.id_posicion
  WHERE e.id_vehiculo = @vehiculo AND e.tipo_evento IN ('SALIDA', 'ENTRADA') AND e.estado <> 'DESCARTADO'
    AND e.fecha_gps_utc >= @desde AND e.fecha_gps_utc < @hasta
  ORDER BY at;`;

/** Registra un viaje, o cierra el que se corrige (@salida) y guarda el nuevo; crea la orden del día si es la primera. */
export const guardarSalida = (retorno: boolean) => `
  SET NOCOUNT ON; SET XACT_ABORT ON;
  IF NOT EXISTS (SELECT 1 FROM dbo.Vehiculos WHERE id_vehiculo = @vehiculo AND activo = 1 AND placa NOT LIKE 'CEL-%')
    THROW 50941, 'El camión elegido no está activo.', 1;
  BEGIN TRANSACTION;
  DECLARE @orden int = (SELECT id_orden FROM dbo.Distribucion_OrdenDespacho WITH (UPDLOCK, HOLDLOCK) WHERE fecha_despacho = @fecha);
  IF @orden IS NULL
  BEGIN
    INSERT dbo.Distribucion_OrdenDespacho (anio, correlativo, fecha_despacho, creada_por)
    SELECT YEAR(@fecha), ISNULL(MAX(correlativo), 0) + 1, @fecha, @usuario
    FROM dbo.Distribucion_OrdenDespacho WITH (UPDLOCK, HOLDLOCK) WHERE anio = YEAR(@fecha);
    SET @orden = SCOPE_IDENTITY();
  END;
  IF @salida IS NOT NULL
  BEGIN
    UPDATE dbo.Distribucion_SalidaProgramada SET vigente = 0, cerrada_por = @usuario, cerrada_utc = SYSUTCDATETIME()
    WHERE id_salida = @salida AND id_orden = @orden AND id_vehiculo = @vehiculo AND vigente = 1;
    IF @@ROWCOUNT = 0 THROW 50942, 'Ese viaje ya fue cambiado.', 1;
  END;
  INSERT dbo.Distribucion_SalidaProgramada
    (id_orden, id_vehiculo, hora_programada, id_chofer, chofer, id_auxiliar, auxiliar, registrada_por${retorno ? ', hora_retorno' : ''})
  VALUES (@orden, @vehiculo, CONVERT(time(0), @hora), @idChofer, @chofer, @idAuxiliar, @auxiliar, @usuario${retorno ? ', CONVERT(time(0), @retorno)' : ''});
  COMMIT;`;

export const QUITAR_SALIDA = `
  UPDATE s SET vigente = 0, cerrada_por = @usuario, cerrada_utc = SYSUTCDATETIME()
  FROM dbo.Distribucion_SalidaProgramada s
  JOIN dbo.Distribucion_OrdenDespacho o ON o.id_orden = s.id_orden
  WHERE o.fecha_despacho = @fecha AND s.id_vehiculo = @vehiculo AND s.id_salida = @salida AND s.vigente = 1;`;

export const CONFIRMAR_ORDEN = `
  UPDATE o SET estado = 'CONFIRMADA', confirmada_por = @usuario, confirmada_utc = SYSUTCDATETIME()
  FROM dbo.Distribucion_OrdenDespacho o
  WHERE o.fecha_despacho = @fecha AND o.estado = 'BORRADOR'
    AND EXISTS (SELECT 1 FROM dbo.Distribucion_SalidaProgramada s WHERE s.id_orden = o.id_orden AND s.vigente = 1);`;
