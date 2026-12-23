/*
  044 - Varios viajes de un camión el mismo día.
  Cambia solo el índice único de la tabla del script 042: antes admitía una salida vigente por camión y día;
  ahora, una por camión, día y hora. No cambia columnas ni filas, y no toca otra tabla ni el ERP.
  Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID('dbo.Distribucion_SalidaProgramada', 'U') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_SalidaProgramada_Viaje'
                   AND object_id = OBJECT_ID('dbo.Distribucion_SalidaProgramada'))
BEGIN
    BEGIN TRANSACTION;
    CREATE UNIQUE INDEX UX_Distribucion_SalidaProgramada_Viaje
        ON dbo.Distribucion_SalidaProgramada (id_orden, id_vehiculo, hora_programada) WHERE vigente = 1;
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_SalidaProgramada_Vigente'
               AND object_id = OBJECT_ID('dbo.Distribucion_SalidaProgramada'))
        DROP INDEX UX_Distribucion_SalidaProgramada_Vigente ON dbo.Distribucion_SalidaProgramada;
    COMMIT;
END;
GO
