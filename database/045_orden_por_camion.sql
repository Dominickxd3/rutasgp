/*
  045 - Una orden de despacho por cada salida de camión.
    Distribucion_Despacho        la orden: su número y la salida que autoriza (horario y personal
                                 están en Distribucion_SalidaProgramada).
    Distribucion_DespachoPedido  los pedidos que quedan cerrados con esa orden.
  Crea dos tablas nuevas y vacías. No cambia ninguna tabla existente ni toca el ERP.
  Nada se borra: al reabrir, la orden queda con vigente = 0. Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID('dbo.Distribucion_Despacho', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_Despacho (
        id_despacho int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Distribucion_Despacho PRIMARY KEY,
        anio smallint NOT NULL,
        correlativo int NOT NULL,
        fecha_despacho date NOT NULL,
        id_salida int NOT NULL CONSTRAINT FK_Distribucion_Despacho_Salida REFERENCES dbo.Distribucion_SalidaProgramada (id_salida),
        id_vehiculo int NOT NULL CONSTRAINT FK_Distribucion_Despacho_Vehiculo REFERENCES dbo.Vehiculos (id_vehiculo),
        vigente bit NOT NULL CONSTRAINT DF_Distribucion_Despacho_Vigente DEFAULT 1,
        creada_por nvarchar(128) NOT NULL,
        creada_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_Despacho_Creada DEFAULT SYSUTCDATETIME(),
        reabierta_por nvarchar(128) NULL,
        reabierta_utc datetime2(3) NULL,
        CONSTRAINT UQ_Distribucion_Despacho_Numero UNIQUE (anio, correlativo)
    );
GO
IF OBJECT_ID('dbo.Distribucion_DespachoPedido', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_DespachoPedido (
        id_despacho int NOT NULL CONSTRAINT FK_Distribucion_DespachoPedido_Despacho REFERENCES dbo.Distribucion_Despacho (id_despacho),
        id_pedido_erp int NOT NULL,
        vigente bit NOT NULL CONSTRAINT DF_Distribucion_DespachoPedido_Vigente DEFAULT 1,
        CONSTRAINT PK_Distribucion_DespachoPedido PRIMARY KEY (id_despacho, id_pedido_erp)
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Distribucion_Despacho_Fecha' AND object_id = OBJECT_ID('dbo.Distribucion_Despacho'))
    CREATE INDEX IX_Distribucion_Despacho_Fecha ON dbo.Distribucion_Despacho (fecha_despacho);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_Despacho_Salida' AND object_id = OBJECT_ID('dbo.Distribucion_Despacho'))
    CREATE UNIQUE INDEX UX_Distribucion_Despacho_Salida ON dbo.Distribucion_Despacho (id_salida) WHERE vigente = 1;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_DespachoPedido_Pedido' AND object_id = OBJECT_ID('dbo.Distribucion_DespachoPedido'))
    CREATE UNIQUE INDEX UX_Distribucion_DespachoPedido_Pedido ON dbo.Distribucion_DespachoPedido (id_pedido_erp) WHERE vigente = 1;
GO
