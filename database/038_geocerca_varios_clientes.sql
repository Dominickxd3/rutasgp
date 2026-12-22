/*
  038: Varios clientes en una misma geocerca (por ejemplo, un mercado).

  El primer cliente sigue en GPS_GeocercasCliente.id_cliente_erp; aquí van los demás.
  Quitar un cliente de la geocerca lo marca con activo = 0: no se borra.

  - Compatible con SQL Server 2014. Se puede ejecutar más de una vez.
  - Tabla nueva y vacía: no cambia ninguna geocerca guardada.
*/
USE DB_GP_DistribucionML;
GO

IF OBJECT_ID(N'dbo.GPS_GeocercaOtrosClientes', N'U') IS NULL
BEGIN
  CREATE TABLE dbo.GPS_GeocercaOtrosClientes (
    id_geocerca            varchar(64)  NOT NULL
      CONSTRAINT FK_GPS_GeocercaOtrosClientes_geocerca REFERENCES dbo.GPS_GeocercasCliente (id_geocerca),
    id_cliente_erp         int          NOT NULL,
    activo                 bit          NOT NULL CONSTRAINT DF_GPS_GeocercaOtrosClientes_activo DEFAULT 1,
    fecha_creacion_utc     datetime2(3) NOT NULL CONSTRAINT DF_GPS_GeocercaOtrosClientes_creacion DEFAULT sysutcdatetime(),
    fecha_modificacion_utc datetime2(3) NOT NULL CONSTRAINT DF_GPS_GeocercaOtrosClientes_modificacion DEFAULT sysutcdatetime(),
    CONSTRAINT PK_GPS_GeocercaOtrosClientes PRIMARY KEY (id_geocerca, id_cliente_erp)
  );
END;
GO

-- Comprobación
SELECT COUNT(*) AS clientes_adicionales FROM dbo.GPS_GeocercaOtrosClientes;
