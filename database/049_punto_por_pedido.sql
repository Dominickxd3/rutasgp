/*
  049 - Punto de entrega elegido en la web para un pedido.
    Distribucion_PedidoPunto  qué punto de entrega (DB_GP_Comercial.dbo.PuntosEntrega) eligió una persona para un pedido.
  Solo guarda lo que se elige a mano: si el pedido ya indica su local, el punto se encuentra solo.
  Crea una tabla nueva y vacía. No cambia ninguna tabla existente, ni la base de Comercial, ni el ERP.
  Nada se borra: al cambiar de punto, la fila anterior queda con vigente = 0. Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID('dbo.Distribucion_PedidoPunto', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_PedidoPunto (
        id_eleccion int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Distribucion_PedidoPunto PRIMARY KEY,
        id_pedido_erp int NOT NULL,
        id_punto int NOT NULL,
        vigente bit NOT NULL CONSTRAINT DF_Distribucion_PedidoPunto_Vigente DEFAULT 1,
        elegido_por nvarchar(128) NOT NULL,
        elegido_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_PedidoPunto_Elegido DEFAULT SYSUTCDATETIME(),
        cerrado_por nvarchar(128) NULL,
        cerrado_utc datetime2(3) NULL
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_PedidoPunto_Vigente' AND object_id = OBJECT_ID('dbo.Distribucion_PedidoPunto'))
    CREATE UNIQUE INDEX UX_Distribucion_PedidoPunto_Vigente ON dbo.Distribucion_PedidoPunto (id_pedido_erp) INCLUDE (id_punto) WHERE vigente = 1;
GO
-- Comprobación: debe decir LISTO
SELECT CASE WHEN EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_PedidoPunto_Vigente' AND is_unique = 1)
    THEN 'LISTO' ELSE 'REVISAR' END AS punto_por_pedido;
GO
