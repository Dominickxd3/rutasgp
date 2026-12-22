-- Conformidad del supervisor sobre un checklist cerrado: una por inspección y no se modifica.
-- Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.GPS_ChecklistConformidades', 'U') IS NULL
    CREATE TABLE dbo.GPS_ChecklistConformidades (
        device_id varchar(128) NOT NULL,
        inspeccion_id uniqueidentifier NOT NULL,
        supervisor_usuario nvarchar(150) NOT NULL,
        supervisor_nombre nvarchar(200) NOT NULL,
        observacion nvarchar(500) NOT NULL,
        firma_json nvarchar(max) NOT NULL,
        firmada_utc datetime2(3) NOT NULL
            CONSTRAINT DF_GPS_ChecklistConformidades_Firmada DEFAULT sysutcdatetime(),
        CONSTRAINT PK_GPS_ChecklistConformidades PRIMARY KEY (device_id, inspeccion_id),
        CONSTRAINT FK_GPS_ChecklistConformidades_Inspeccion FOREIGN KEY (device_id, inspeccion_id)
            REFERENCES dbo.GPS_ChecklistInspecciones (device_id, inspeccion_id)
    );
GO
