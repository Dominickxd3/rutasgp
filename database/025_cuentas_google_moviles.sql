-- Cuentas de Google que piden entrar a la app GP Rutas.
-- Separadas de los usuarios del ERP: cada cuenta queda PENDIENTE hasta que un
-- administrador la aprueba (o rechaza) desde la web, en Celulares GPS.
-- Compatible con SQL Server 2014.
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.GPS_CuentasGoogleMoviles', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_CuentasGoogleMoviles (
        id_cuenta int IDENTITY(1, 1) NOT NULL,
        google_sub varchar(64) NOT NULL,
        correo varchar(150) NOT NULL,
        nombre nvarchar(150) NULL,
        estado varchar(12) NOT NULL
            CONSTRAINT DF_GPS_CuentasGoogleMoviles_Estado DEFAULT 'PENDIENTE',
        device_id varchar(128) NULL,
        modelo nvarchar(120) NULL,
        solicitado_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_CuentasGoogleMoviles_Solicitado DEFAULT sysutcdatetime(),
        ultimo_intento_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_CuentasGoogleMoviles_Intento DEFAULT sysutcdatetime(),
        revisado_utc datetime2(3) NULL,
        revisado_por varchar(50) NULL,
        CONSTRAINT PK_GPS_CuentasGoogleMoviles PRIMARY KEY (id_cuenta),
        CONSTRAINT UQ_GPS_CuentasGoogleMoviles_Sub UNIQUE (google_sub),
        CONSTRAINT CK_GPS_CuentasGoogleMoviles_Estado CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA'))
    );
    CREATE INDEX IX_GPS_CuentasGoogleMoviles_Correo ON dbo.GPS_CuentasGoogleMoviles (correo);
END;
GO
