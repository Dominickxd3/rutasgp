IF OBJECT_ID('dbo.GPS_EntregasMoviles', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_EntregasMoviles (
        device_id varchar(128) NOT NULL,
        entrega_id uniqueidentifier NOT NULL,
        despacho_id nvarchar(200) NOT NULL,
        destino_id nvarchar(200) NOT NULL,
        confirmada_utc datetime2(3) NOT NULL,
        recibida_utc datetime2(3) NOT NULL CONSTRAINT DF_GPS_EntregasMoviles_Recibida DEFAULT sysutcdatetime(),
        usuario_sync nvarchar(128) NOT NULL,
        datos_json nvarchar(max) NOT NULL,
        CONSTRAINT PK_GPS_EntregasMoviles PRIMARY KEY (device_id, entrega_id),
        CONSTRAINT CK_GPS_EntregasMoviles_Json CHECK (ISJSON(datos_json) = 1)
    );
    CREATE INDEX IX_GPS_EntregasMoviles_Destino ON dbo.GPS_EntregasMoviles
        (despacho_id, destino_id, confirmada_utc);
END;
