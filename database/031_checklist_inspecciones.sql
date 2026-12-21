-- Inspecciones Pre-Uso cerradas en el celular y sus fotografías.
-- Las fotos se guardan como archivos en CHECKLIST_FOTOS_DIR; aquí queda cuáles
-- se esperan y cuáles llegaron (recibida_utc NULL = todavía falta).
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.GPS_ChecklistInspecciones', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.GPS_ChecklistInspecciones (
        device_id varchar(128) NOT NULL,
        inspeccion_id uniqueidentifier NOT NULL,
        fecha_operativa date NOT NULL,
        placa nvarchar(15) NOT NULL,
        unidad_id int NOT NULL,
        iniciada_utc datetime2(3) NOT NULL,
        cerrada_utc datetime2(3) NOT NULL,
        recibida_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_ChecklistInspecciones_Recibida DEFAULT sysutcdatetime(),
        usuario nvarchar(128) NOT NULL,
        usuario_sync nvarchar(128) NOT NULL,
        inspector_dni varchar(8) NOT NULL,
        inspector_nombre nvarchar(200) NOT NULL,
        hallazgos tinyint NOT NULL,
        riesgos tinyint NOT NULL,
        datos_json nvarchar(max) NOT NULL,
        CONSTRAINT PK_GPS_ChecklistInspecciones PRIMARY KEY (device_id, inspeccion_id)
    );
    CREATE INDEX IX_GPS_ChecklistInspecciones_Fecha
        ON dbo.GPS_ChecklistInspecciones (fecha_operativa, placa);
END;
GO
IF OBJECT_ID('dbo.GPS_ChecklistFotos', 'U') IS NULL
    CREATE TABLE dbo.GPS_ChecklistFotos (
        device_id varchar(128) NOT NULL,
        inspeccion_id uniqueidentifier NOT NULL,
        foto_id uniqueidentifier NOT NULL,
        control tinyint NOT NULL,
        tamano_bytes int NULL,
        sha256 char(64) NULL,
        recibida_utc datetime2(3) NULL,
        CONSTRAINT PK_GPS_ChecklistFotos PRIMARY KEY (device_id, inspeccion_id, foto_id),
        CONSTRAINT FK_GPS_ChecklistFotos_Inspeccion FOREIGN KEY (device_id, inspeccion_id)
            REFERENCES dbo.GPS_ChecklistInspecciones (device_id, inspeccion_id)
    );
GO
-- Cuándo se copió cada una a la carpeta compartida (NULL = pendiente; se reintenta).
IF COL_LENGTH('dbo.GPS_ChecklistInspecciones', 'en_carpeta_utc') IS NULL
    ALTER TABLE dbo.GPS_ChecklistInspecciones ADD en_carpeta_utc datetime2(3) NULL;
GO
IF COL_LENGTH('dbo.GPS_ChecklistFotos', 'en_carpeta_utc') IS NULL
    ALTER TABLE dbo.GPS_ChecklistFotos ADD en_carpeta_utc datetime2(3) NULL;
GO
