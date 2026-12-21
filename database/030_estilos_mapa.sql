/*
  030 · Estilos del mapa y clasificación manual de ubicaciones de cliente.

  1. dbo.GPS_EstilosMapa: color de cada categoría de ubicación, compartido por todos
     los usuarios (Cliente principal, directo, tercero, sede, zona y sin clasificar).
     Sin filas, la web usa los colores predeterminados.
  2. dbo.GPS_GeocercasCliente.clasificacion: solo para clientes SIN vínculo al ERP.
     Los vinculados toman su clasificación de dbo.ERP_Clientes.tipo_cliente_codigo
     (210001 Directo, 210002 Tercero, 210003 Principal); no se duplica.

  No toca geometrías, sedes ni el algoritmo de salidas y retornos.
  SQL Server 2014. Se puede ejecutar más de una vez.
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.GPS_EstilosMapa', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.GPS_EstilosMapa (
    categoria               varchar(20)   NOT NULL CONSTRAINT PK_GPS_EstilosMapa PRIMARY KEY,
    color                   char(7)       NOT NULL,
    usuario                 nvarchar(80)  NULL,
    fecha_modificacion_utc  datetime2(3)  NOT NULL CONSTRAINT DF_GPS_EstilosMapa_fecha DEFAULT sysutcdatetime(),
    CONSTRAINT CK_GPS_EstilosMapa_categoria
      CHECK (categoria IN ('PRINCIPAL', 'DIRECTO', 'TERCERO', 'SEDE', 'ZONA', 'SIN_CLASIFICAR')),
    CONSTRAINT CK_GPS_EstilosMapa_color CHECK (color LIKE '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]')
  );
END;

IF COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'clasificacion') IS NULL
BEGIN
  ALTER TABLE dbo.GPS_GeocercasCliente ADD clasificacion varchar(10) NULL;
END;

IF OBJECT_ID(N'dbo.CK_GPS_GeocercasCliente_clasificacion', N'C') IS NULL
BEGIN
  EXEC (N'ALTER TABLE dbo.GPS_GeocercasCliente ADD CONSTRAINT CK_GPS_GeocercasCliente_clasificacion
    CHECK (clasificacion IS NULL OR clasificacion IN (''PRINCIPAL'', ''DIRECTO'', ''TERCERO''));');
END;

COMMIT TRANSACTION;

-- Comprobación
SELECT
  (SELECT COUNT(*) FROM sys.tables WHERE name = 'GPS_EstilosMapa') AS tabla_estilos,
  COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'clasificacion') AS columna_clasificacion;
