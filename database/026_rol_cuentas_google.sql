-- Rol de cada cuenta de Google de la app GP Rutas (se elige al aprobarla en la web).
-- CONDUCTOR (por defecto), SUPERVISOR o ADMIN. Las cuentas existentes quedan como CONDUCTOR.
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
IF COL_LENGTH('dbo.GPS_CuentasGoogleMoviles', 'rol') IS NULL
BEGIN
    ALTER TABLE dbo.GPS_CuentasGoogleMoviles
        ADD rol varchar(12) NOT NULL
            CONSTRAINT DF_GPS_CuentasGoogleMoviles_Rol DEFAULT 'CONDUCTOR';
END;
GO
IF OBJECT_ID('dbo.CK_GPS_CuentasGoogleMoviles_Rol', 'C') IS NULL
BEGIN
    ALTER TABLE dbo.GPS_CuentasGoogleMoviles
        ADD CONSTRAINT CK_GPS_CuentasGoogleMoviles_Rol CHECK (rol IN ('CONDUCTOR', 'SUPERVISOR', 'ADMIN'));
END;
GO
