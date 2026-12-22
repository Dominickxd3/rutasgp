/*
  041: Departamento, provincia y distrito de cada geocerca de cliente o zona.

  - Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
  - Columnas nuevas y vacías: no cambia ninguna geocerca guardada.
*/
USE DB_GP_DistribucionML;
GO

IF COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'departamento') IS NULL
  ALTER TABLE dbo.GPS_GeocercasCliente ADD departamento nvarchar(60) NULL;
IF COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'provincia') IS NULL
  ALTER TABLE dbo.GPS_GeocercasCliente ADD provincia nvarchar(60) NULL;
IF COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'distrito') IS NULL
  ALTER TABLE dbo.GPS_GeocercasCliente ADD distrito nvarchar(60) NULL;
GO

-- Comprobación
SELECT COUNT(*) AS geocercas, COUNT(distrito) AS con_distrito FROM dbo.GPS_GeocercasCliente;
