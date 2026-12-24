/*
  047 - Historial de avisos de batería baja de los celulares.
  GPS_DiagnosticoMovil solo guarda el último diagnóstico; aquí queda cuándo bajó la batería.
  Se puede ejecutar más de una vez. No modifica datos existentes.
*/
USE DB_GP_DistribucionML;
GO
SET XACT_ABORT ON;
IF OBJECT_ID('dbo.GPS_AlertasBateriaMovil', 'U') IS NULL
CREATE TABLE dbo.GPS_AlertasBateriaMovil (
  id_alerta bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_GPS_AlertasBateriaMovil PRIMARY KEY,
  device_id varchar(128) NOT NULL,
  bateria_pct tinyint NOT NULL,
  observado_utc datetime2(3) NOT NULL,
  recibido_utc datetime2(3) NOT NULL CONSTRAINT DF_GPS_AlertasBateriaMovil_Recibido DEFAULT SYSUTCDATETIME()
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_GPS_AlertasBateriaMovil_Recibido' AND object_id = OBJECT_ID('dbo.GPS_AlertasBateriaMovil'))
CREATE INDEX IX_GPS_AlertasBateriaMovil_Recibido ON dbo.GPS_AlertasBateriaMovil (recibido_utc);
GO
