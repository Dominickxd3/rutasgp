-- Diagnóstico técnico de los celulares: batería, precisión GPS, conexión, posiciones
-- pendientes, permisos, almacenamiento y versión del aplicativo.
-- Una fila por celular con su último diagnóstico; no guarda historial ni toca otras tablas.
-- NULL = el aplicativo no informó el dato (la web muestra «No disponible»).
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.GPS_DiagnosticoMovil', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_DiagnosticoMovil (
        device_id varchar(128) NOT NULL
            CONSTRAINT PK_GPS_DiagnosticoMovil PRIMARY KEY,
        observado_utc datetime2(3) NOT NULL,
        recibido_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_DiagnosticoMovil_Recibido DEFAULT sysutcdatetime(),
        bateria_pct tinyint NULL,
        cargando bit NULL,
        ahorro_energia bit NULL,
        -- 1 = Android no limita el aplicativo en segundo plano
        sin_restriccion_bateria bit NULL,
        servicio_gps bit NULL,
        ubicacion_habilitada bit NULL,
        permiso_ubicacion_precisa bit NULL,
        permiso_segundo_plano bit NULL,
        precision_m decimal(8, 2) NULL,
        -- WIFI, DATOS_MOVILES u OTRA
        conexion varchar(20) NULL,
        posiciones_pendientes int NULL,
        almacenamiento_libre_bytes bigint NULL,
        almacenamiento_total_bytes bigint NULL,
        version_app varchar(30) NULL,
        version_codigo int NULL
    );
END;
GO
