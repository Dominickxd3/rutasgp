IF OBJECT_ID('dbo.GPS_EstadosUbicacionMovil', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_EstadosUbicacionMovil (
        device_id varchar(128) NOT NULL,
        evento_id uniqueidentifier NOT NULL,
        estado varchar(32) NOT NULL,
        placa varchar(15) NOT NULL,
        observado_utc datetime2(3) NOT NULL,
        recibido_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_EstadosUbicacionMovil_Recibido DEFAULT sysutcdatetime(),
        CONSTRAINT PK_GPS_EstadosUbicacionMovil PRIMARY KEY (device_id, evento_id),
        CONSTRAINT CK_GPS_EstadosUbicacionMovil_Estado CHECK (estado IN (
            'UBICACION_ACTIVADA', 'UBICACION_DESACTIVADA', 'PERMISO_UBICACION_FALTANTE', 'APAGADO_REPORTADO'
        ))
    );
    CREATE INDEX IX_GPS_EstadosUbicacionMovil_Fecha
        ON dbo.GPS_EstadosUbicacionMovil (device_id, observado_utc DESC, recibido_utc DESC)
        INCLUDE (estado, placa);
END;
