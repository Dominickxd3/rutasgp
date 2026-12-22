-- Permiso para la web separado del rol de la app, y origen (web o app) de solicitudes e ingresos.
-- Solo agrega columnas que aceptan NULL: no cambia ninguna fila.
--   acceso_web NULL = como hasta ahora: el rol ADMIN entra a la web y los demás no.
--   origen NULL     = anterior a este cambio.
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
SET XACT_ABORT ON;
IF COL_LENGTH('dbo.GPS_CuentasGoogleMoviles', 'acceso_web') IS NULL
    ALTER TABLE dbo.GPS_CuentasGoogleMoviles ADD acceso_web varchar(12) NULL
        CONSTRAINT CK_GPS_CuentasGoogleMoviles_AccesoWeb CHECK (acceso_web IN ('NO', 'CONSULTA', 'ADMIN'));
IF COL_LENGTH('dbo.GPS_CuentasGoogleMoviles', 'origen') IS NULL
    ALTER TABLE dbo.GPS_CuentasGoogleMoviles ADD origen varchar(4) NULL
        CONSTRAINT CK_GPS_CuentasGoogleMoviles_Origen CHECK (origen IN ('APP', 'WEB'));
IF OBJECT_ID('dbo.GPS_AuditoriaAccesos', 'U') IS NOT NULL AND COL_LENGTH('dbo.GPS_AuditoriaAccesos', 'origen') IS NULL
    ALTER TABLE dbo.GPS_AuditoriaAccesos ADD origen varchar(4) NULL
        CONSTRAINT CK_GPS_AuditoriaAccesos_Origen CHECK (origen IN ('APP', 'WEB'));
GO
