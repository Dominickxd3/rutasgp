/*
  029: Auditoría de cambios en las ubicaciones (geocercas de clientes y zonas).

  Cada alta, cambio, activación, desactivación o importación queda registrada con
  la versión anterior y la nueva. No se borra nada: el historial es solo de inserción.

  - Compatible con SQL Server 2014 (sin OPENJSON, STRING_AGG ni DROP ... IF EXISTS).
  - Se puede ejecutar más de una vez.
  - Mientras no se aplique, la API sigue funcionando y no guarda la auditoría.

  `usuario` guarda el nombre de quien inició sesión en la web, o «ERP (automático)» cuando el
  sistema activa o anula la geocerca porque cambió el estado de su cliente en el ERP.
*/
USE DB_GP_DistribucionML;
GO

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.GPS_GeocercasAuditoria', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.GPS_GeocercasAuditoria (
    id_auditoria     bigint IDENTITY(1,1) NOT NULL CONSTRAINT PK_GPS_GeocercasAuditoria PRIMARY KEY,
    id_geocerca      varchar(64)   NOT NULL,
    accion           varchar(12)   NOT NULL,   -- CREAR | MODIFICAR | ACTIVAR | DESACTIVAR | IMPORTAR
    usuario          nvarchar(80)  NULL,
    antes_json       nvarchar(max) NULL,
    despues_json     nvarchar(max) NULL,
    fecha_utc        datetime2(3)  NOT NULL CONSTRAINT DF_GPS_GeocercasAuditoria_fecha DEFAULT sysutcdatetime(),
    CONSTRAINT CK_GPS_GeocercasAuditoria_accion
      CHECK (accion IN ('CREAR', 'MODIFICAR', 'ACTIVAR', 'DESACTIVAR', 'IMPORTAR'))
  );
  CREATE INDEX IX_GPS_GeocercasAuditoria_geocerca ON dbo.GPS_GeocercasAuditoria (id_geocerca, fecha_utc DESC);
END;

-- Tipo de ubicación guardado en el servidor: CLIENTE (con o sin cliente ERP) o ZONA
-- (área operativa: estacionamiento, zona de carga…). Antes las zonas solo vivían en el navegador.
IF COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'tipo_ubicacion') IS NULL
BEGIN
  ALTER TABLE dbo.GPS_GeocercasCliente
    ADD tipo_ubicacion varchar(10) NOT NULL
      CONSTRAINT DF_GPS_GeocercasCliente_tipo DEFAULT 'CLIENTE';
END;

COMMIT TRANSACTION;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_GPS_GeocercasCliente_tipo')
  ALTER TABLE dbo.GPS_GeocercasCliente WITH CHECK
    ADD CONSTRAINT CK_GPS_GeocercasCliente_tipo CHECK (tipo_ubicacion IN ('CLIENTE', 'ZONA'));
GO

-- Comprobación
SELECT
  (SELECT COUNT(*) FROM sys.tables WHERE name = 'GPS_GeocercasAuditoria') AS tabla_auditoria,
  COL_LENGTH(N'dbo.GPS_GeocercasCliente', N'tipo_ubicacion') AS columna_tipo;
