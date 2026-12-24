/*
  048 - Paradas de más de 10 minutos que registra la app: a quién se le pidió el motivo, qué respondió
  o por qué no correspondía pedirlo. La hora de inicio es la misma del evento STOP_START.
  Se puede ejecutar más de una vez. No modifica datos existentes. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET XACT_ABORT ON;
IF OBJECT_ID('dbo.GPS_ParadasMoviles', 'U') IS NULL
CREATE TABLE dbo.GPS_ParadasMoviles (
  device_id varchar(128) NOT NULL,
  parada_id uniqueidentifier NOT NULL,
  inicio_utc datetime2(3) NOT NULL,
  actualizada_ms bigint NOT NULL,
  recibida_utc datetime2(3) NOT NULL CONSTRAINT DF_GPS_ParadasMoviles_Recibida DEFAULT SYSUTCDATETIME(),
  usuario_sync nvarchar(128) NOT NULL,
  datos_json nvarchar(max) NOT NULL,
  CONSTRAINT PK_GPS_ParadasMoviles PRIMARY KEY (device_id, parada_id)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_GPS_ParadasMoviles_Inicio' AND object_id = OBJECT_ID('dbo.GPS_ParadasMoviles'))
CREATE INDEX IX_GPS_ParadasMoviles_Inicio ON dbo.GPS_ParadasMoviles (inicio_utc);
GO
