-- Historial de asignaciones de celulares a camiones.
-- Hasta ahora GPS_DispositivosMoviles solo guarda la asignación actual: si un
-- celular cambia de camión, los recorridos pasados se comparan con el camión
-- equivocado. Este script:
-- 1) Crea GPS_HistorialAsignacionCelular: un periodo por fila [desde_utc, hasta_utc).
--    hasta_utc NULL = asignación vigente.
-- 2) Carga la asignación actual de cada celular como primer periodo.
-- 3) Crea un trigger que cierra el periodo vigente y abre otro cada vez que cambia
--    id_vehiculo (desde la web, la API o SSMS). No hace falta cambiar la API.
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
-- NO modifica GPS_DispositivosMoviles ni ninguna posición GPS.
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.GPS_HistorialAsignacionCelular', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_HistorialAsignacionCelular (
        id_historial bigint IDENTITY(1, 1) NOT NULL
            CONSTRAINT PK_GPS_HistorialAsignacionCelular PRIMARY KEY,
        device_id varchar(128) NOT NULL,
        id_vehiculo int NOT NULL,
        desde_utc datetime2(3) NOT NULL,
        hasta_utc datetime2(3) NULL,
        asignado_por varchar(50) NULL,
        -- 'CARGA_INICIAL' para la fila creada por este script, 'CAMBIO' para las del trigger.
        origen varchar(20) NOT NULL
            CONSTRAINT DF_GPS_HistorialAsignacionCelular_Origen DEFAULT 'CAMBIO',
        registrado_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_HistorialAsignacionCelular_Registrado DEFAULT sysutcdatetime()
    );
    CREATE INDEX IX_GPS_HistorialAsignacionCelular_Device
        ON dbo.GPS_HistorialAsignacionCelular (device_id, desde_utc) INCLUDE (id_vehiculo, hasta_utc);
    CREATE INDEX IX_GPS_HistorialAsignacionCelular_Vehiculo
        ON dbo.GPS_HistorialAsignacionCelular (id_vehiculo, desde_utc) INCLUDE (device_id, hasta_utc);
END;
GO
-- Carga inicial: solo celulares asignados que todavía no tienen un periodo vigente.
-- Se desconoce la historia anterior; el periodo empieza en la última asignación registrada.
INSERT INTO dbo.GPS_HistorialAsignacionCelular (device_id, id_vehiculo, desde_utc, asignado_por, origen)
SELECT d.device_id, d.id_vehiculo,
       COALESCE(d.fecha_asignacion_utc, d.primer_contacto_utc),
       d.asignado_por, 'CARGA_INICIAL'
FROM dbo.GPS_DispositivosMoviles d
WHERE d.id_vehiculo IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM dbo.GPS_HistorialAsignacionCelular h
      WHERE h.device_id = d.device_id AND h.hasta_utc IS NULL
  );
GO
IF OBJECT_ID('dbo.TR_GPS_DispositivosMoviles_HistorialAsignacion', 'TR') IS NOT NULL
    DROP TRIGGER dbo.TR_GPS_DispositivosMoviles_HistorialAsignacion;
GO
CREATE TRIGGER dbo.TR_GPS_DispositivosMoviles_HistorialAsignacion
ON dbo.GPS_DispositivosMoviles
AFTER INSERT, UPDATE
AS
BEGIN
    -- Obligatorio: la API lee rowsAffected[0] del UPDATE de asignación. Sin NOCOUNT,
    -- las filas del trigger se mezclarían en ese conteo.
    SET NOCOUNT ON;
    IF NOT UPDATE(id_vehiculo) RETURN;

    DECLARE @ahora datetime2(3) = sysutcdatetime();
    DECLARE @cambios TABLE (device_id varchar(128) PRIMARY KEY, nuevo int NULL, asignado_por varchar(50) NULL);

    INSERT INTO @cambios (device_id, nuevo, asignado_por)
    SELECT i.device_id, i.id_vehiculo, i.asignado_por
    FROM inserted i
    LEFT JOIN deleted d ON d.device_id = i.device_id
    WHERE ISNULL(i.id_vehiculo, -1) <> ISNULL(d.id_vehiculo, -1);

    IF NOT EXISTS (SELECT 1 FROM @cambios) RETURN;

    UPDATE h SET hasta_utc = @ahora
    FROM dbo.GPS_HistorialAsignacionCelular h
    JOIN @cambios c ON c.device_id = h.device_id
    WHERE h.hasta_utc IS NULL;

    INSERT INTO dbo.GPS_HistorialAsignacionCelular (device_id, id_vehiculo, desde_utc, asignado_por, origen)
    SELECT c.device_id, c.nuevo, @ahora, c.asignado_por, 'CAMBIO'
    FROM @cambios c
    WHERE c.nuevo IS NOT NULL;
END;
GO
-- Comprobación: cada celular debe tener como máximo un periodo vigente.
SELECT device_id, COUNT(*) AS vigentes
FROM dbo.GPS_HistorialAsignacionCelular
WHERE hasta_utc IS NULL
GROUP BY device_id
HAVING COUNT(*) > 1;
GO
-- Consulta de ejemplo: ¿con qué camión estaba cada celular en un momento dado (UTC)?
-- DECLARE @momento datetime2(3) = '2026-12-19T17:30:00';
-- SELECT h.device_id, v.placa, h.desde_utc, h.hasta_utc
-- FROM dbo.GPS_HistorialAsignacionCelular h
-- JOIN dbo.Vehiculos v ON v.id_vehiculo = h.id_vehiculo
-- WHERE h.desde_utc <= @momento AND (h.hasta_utc IS NULL OR h.hasta_utc > @momento);
