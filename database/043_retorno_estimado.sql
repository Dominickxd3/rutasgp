/*
  043 - Hora estimada de regreso a planta en cada salida programada.
  Agrega una columna nueva y vacía a la tabla del script 042. No cambia otra tabla ni toca el ERP.
  Si es igual o menor que la hora de salida, el regreso es al día siguiente.
  Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
IF OBJECT_ID('dbo.Distribucion_SalidaProgramada', 'U') IS NOT NULL
   AND COL_LENGTH('dbo.Distribucion_SalidaProgramada', 'hora_retorno') IS NULL
    ALTER TABLE dbo.Distribucion_SalidaProgramada ADD hora_retorno time(0) NULL;
GO
