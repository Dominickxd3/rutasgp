-- Auditoría de accesos a la aplicación móvil: quién pidió entrar, quién lo aprobó o
-- rechazó, cambios de rol, celulares liberados o retirados e ingresos, con la IP de origen.
-- Solo se agregan filas. Los datos anteriores a esta tabla quedan sin IP: nunca se guardó.
-- Al crearla copia lo que ya consta en GPS_CuentasGoogleMoviles (solicitud y última decisión).
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
SET XACT_ABORT ON;
IF OBJECT_ID('dbo.GPS_AuditoriaAccesos', 'U') IS NULL
BEGIN
    BEGIN TRANSACTION;
    CREATE TABLE dbo.GPS_AuditoriaAccesos (
        id_auditoria bigint IDENTITY(1, 1) NOT NULL
            CONSTRAINT PK_GPS_AuditoriaAccesos PRIMARY KEY,
        fecha_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_AuditoriaAccesos_Fecha DEFAULT sysutcdatetime(),
        -- SOLICITUD, APROBADA, RECHAZADA, PENDIENTE, ROL, LIBERADA, INGRESO, INGRESO_RECHAZADO,
        -- CELULAR_RETIRADO, CELULAR_REACTIVADO
        accion varchar(20) NOT NULL,
        -- NULL = celular sin ninguna cuenta vinculada
        cuenta varchar(150) NULL,
        device_id varchar(128) NULL,
        rol varchar(12) NULL,
        detalle nvarchar(300) NULL,
        -- Administrador que tomó la decisión; NULL = la persona desde la app o autor no registrado
        realizado_por nvarchar(150) NULL,
        ip varchar(45) NULL
    );
    INSERT INTO dbo.GPS_AuditoriaAccesos (fecha_utc, accion, cuenta, device_id, rol, realizado_por)
    SELECT h.fecha, h.accion, h.correo, h.device_id, h.rol, h.autor
    FROM (
        SELECT solicitado_utc AS fecha, 'SOLICITUD' AS accion, correo, device_id, CAST(NULL AS varchar(12)) AS rol, CAST(NULL AS varchar(50)) AS autor
        FROM dbo.GPS_CuentasGoogleMoviles
        UNION ALL
        SELECT revisado_utc, estado, correo, device_id, rol, revisado_por
        FROM dbo.GPS_CuentasGoogleMoviles WHERE revisado_utc IS NOT NULL
    ) h
    ORDER BY h.fecha;
    COMMIT;
END;
GO
