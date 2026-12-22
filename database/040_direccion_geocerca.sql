/*
  040: Dirección escrita de cada geocerca de cliente o zona.

  - Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
  - Columna nueva y vacía: no cambia ninguna geocerca guardada.
*/
USE DB_GP_DistribucionML;
GO

IF COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'direccion') IS NULL
  ALTER TABLE dbo.GPS_GeocercasCliente ADD direccion nvarchar(250) NULL;
GO

-- Comprobación
SELECT COUNT(*) AS geocercas, COUNT(direccion) AS con_direccion FROM dbo.GPS_GeocercasCliente;
