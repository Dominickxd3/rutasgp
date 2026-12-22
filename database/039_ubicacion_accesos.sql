/*
  039 - Punto desde el que se ingresó a la web.
  Agrega tres columnas vacías a GPS_AuditoriaAccesos. No cambia ninguna fila existente.
  El punto lo entrega el navegador solo si la persona lo permite; NULL = no se compartió.
  Se puede ejecutar más de una vez. Requiere 033_auditoria_accesos.sql.
*/
USE DB_GP_DistribucionML;
GO
SET XACT_ABORT ON;
IF OBJECT_ID('dbo.GPS_AuditoriaAccesos', 'U') IS NOT NULL AND COL_LENGTH('dbo.GPS_AuditoriaAccesos', 'latitud') IS NULL
    ALTER TABLE dbo.GPS_AuditoriaAccesos ADD
        latitud decimal(9, 6) NULL,
        longitud decimal(9, 6) NULL,
        precision_m int NULL;
GO
