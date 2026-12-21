/*
  021 - Geocercas de clientes dibujadas en la web (Herramientas > Geocercas, tipo "Cliente").

  Se ejecuta una sola vez en DB_GP_DistribucionML, ANTES de desplegar la versión
  que incluye /api/client-geofences. Es idempotente y no modifica tablas existentes.
  El cliente se vincula por id_cliente_erp con la copia local dbo.ERP_Clientes
  (solo lectura; el ERP no se modifica).
*/
SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.GPS_GeocercasCliente', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.GPS_GeocercasCliente (
    id_geocerca             varchar(64)   NOT NULL CONSTRAINT PK_GPS_GeocercasCliente PRIMARY KEY,
    id_cliente_erp          int           NULL,
    nombre                  nvarchar(150) NOT NULL,
    color                   varchar(9)    NULL,
    tipo_forma              varchar(10)   NOT NULL,   -- CIRCULO | POLIGONO
    geometria_json          nvarchar(max) NOT NULL,   -- {shape, latitude, longitude, radius} o {shape, vertices}
    activo                  bit           NOT NULL CONSTRAINT DF_GPS_GeocercasCliente_activo DEFAULT 1,
    fecha_creacion_utc      datetime2(3)  NOT NULL CONSTRAINT DF_GPS_GeocercasCliente_creacion DEFAULT sysutcdatetime(),
    fecha_modificacion_utc  datetime2(3)  NOT NULL CONSTRAINT DF_GPS_GeocercasCliente_modificacion DEFAULT sysutcdatetime()
  );
  CREATE INDEX IX_GPS_GeocercasCliente_cliente ON dbo.GPS_GeocercasCliente (id_cliente_erp) WHERE activo = 1;
END;

COMMIT TRANSACTION;
