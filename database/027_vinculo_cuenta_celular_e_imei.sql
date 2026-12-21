-- Una cuenta, un celular (app GP Rutas).
-- 1) GPS_VinculoCuentaCelular: la primera vez que una cuenta (usuario del ERP o
--    correo de Google) entra en la app, queda vinculada a ese celular. Desde otro
--    celular no puede entrar hasta que Sistemas libere el vínculo (borrando la fila).
--    Los administradores no se vinculan.
-- 2) IMEI, IMEI 2 y número de serie de cada celular, registrados a mano desde la
--    web o SSMS (Android no deja que la app los lea).
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.GPS_VinculoCuentaCelular', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_VinculoCuentaCelular (
        cuenta varchar(150) NOT NULL,
        device_id varchar(128) NOT NULL,
        vinculado_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_VinculoCuentaCelular_Vinculado DEFAULT sysutcdatetime(),
        ultimo_ingreso_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_VinculoCuentaCelular_Ingreso DEFAULT sysutcdatetime(),
        CONSTRAINT PK_GPS_VinculoCuentaCelular PRIMARY KEY (cuenta)
    );
    CREATE INDEX IX_GPS_VinculoCuentaCelular_Device ON dbo.GPS_VinculoCuentaCelular (device_id);
END;
GO
IF COL_LENGTH('dbo.GPS_DispositivosMoviles', 'imei') IS NULL
    ALTER TABLE dbo.GPS_DispositivosMoviles ADD imei varchar(20) NULL;
GO
IF COL_LENGTH('dbo.GPS_DispositivosMoviles', 'imei2') IS NULL
    ALTER TABLE dbo.GPS_DispositivosMoviles ADD imei2 varchar(20) NULL;
GO
IF COL_LENGTH('dbo.GPS_DispositivosMoviles', 'numero_serie') IS NULL
    ALTER TABLE dbo.GPS_DispositivosMoviles ADD numero_serie varchar(40) NULL;
GO
