/*
  051 - Trasbordos: pedidos que pasan de un camión a otro vehículo.
    Distribucion_PedidoTrasbordo   antes de salir: qué pedidos van al camión del cliente o a una agencia, y dónde se encuentran.
    Distribucion_Trasbordo         el trasbordo hecho: de qué orden salió, quién recibió, por qué, a qué hora y dónde estaban los camiones.
    Distribucion_TrasbordoPedido   los pedidos que pasaron.
    Distribucion_TrasbordoFoto     sus fotografías (el archivo se guarda en el servidor).
  Crea cuatro tablas nuevas y vacías. No cambia ninguna tabla existente ni toca el ERP.
  Nada se borra: un trasbordo equivocado se anula con su motivo. Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID('dbo.Distribucion_PedidoTrasbordo', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_PedidoTrasbordo (
        id_marca int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Distribucion_PedidoTrasbordo PRIMARY KEY,
        id_pedido_erp int NOT NULL,
        -- NINGUNO: su ruta es de trasbordos, pero esta vez se reparte normal
        destino varchar(10) NOT NULL CONSTRAINT CK_Distribucion_PedidoTrasbordo_Destino CHECK (destino IN ('CLIENTE', 'AGENCIA', 'NINGUNO')),
        agencia nvarchar(150) NULL,
        punto_encuentro nvarchar(250) NULL,
        vigente bit NOT NULL CONSTRAINT DF_Distribucion_PedidoTrasbordo_Vigente DEFAULT 1,
        marcado_por nvarchar(128) NOT NULL,
        marcado_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_PedidoTrasbordo_Marcado DEFAULT SYSUTCDATETIME(),
        cerrado_por nvarchar(128) NULL,
        cerrado_utc datetime2(3) NULL
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_PedidoTrasbordo_Vigente' AND object_id = OBJECT_ID('dbo.Distribucion_PedidoTrasbordo'))
    CREATE UNIQUE INDEX UX_Distribucion_PedidoTrasbordo_Vigente ON dbo.Distribucion_PedidoTrasbordo (id_pedido_erp) WHERE vigente = 1;
GO
IF OBJECT_ID('dbo.Distribucion_Trasbordo', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_Trasbordo (
        id_trasbordo int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Distribucion_Trasbordo PRIMARY KEY,
        tipo varchar(10) NOT NULL CONSTRAINT CK_Distribucion_Trasbordo_Tipo CHECK (tipo IN ('PROPIO', 'CLIENTE', 'AGENCIA')),
        motivo varchar(20) NOT NULL CONSTRAINT CK_Distribucion_Trasbordo_Motivo
            CHECK (motivo IN ('NO_LLEGA', 'EXCESO_CARGA', 'FALLA_CAMION', 'RECOGE_CLIENTE', 'ENVIO_PROVINCIA', 'OTRO')),
        nota nvarchar(500) NULL,
        fecha_despacho date NOT NULL,
        ocurrido_utc datetime2(3) NOT NULL,
        -- Quién entrega: se copia el personal porque una salida reabierta puede cambiarlo
        id_despacho_origen int NOT NULL CONSTRAINT FK_Distribucion_Trasbordo_Origen REFERENCES dbo.Distribucion_Despacho (id_despacho),
        id_vehiculo_origen int NOT NULL CONSTRAINT FK_Distribucion_Trasbordo_VehiculoOrigen REFERENCES dbo.Vehiculos (id_vehiculo),
        chofer_origen nvarchar(200) NOT NULL,
        auxiliar_origen nvarchar(200) NULL,
        latitud_origen decimal(9, 6) NULL,
        longitud_origen decimal(9, 6) NULL,
        gps_origen_utc datetime2(3) NULL,
        -- Quién recibe: otro camión de la empresa...
        id_despacho_destino int NULL CONSTRAINT FK_Distribucion_Trasbordo_Destino REFERENCES dbo.Distribucion_Despacho (id_despacho),
        id_vehiculo_destino int NULL CONSTRAINT FK_Distribucion_Trasbordo_VehiculoDestino REFERENCES dbo.Vehiculos (id_vehiculo),
        chofer_destino nvarchar(200) NULL,
        auxiliar_destino nvarchar(200) NULL,
        latitud_destino decimal(9, 6) NULL,
        longitud_destino decimal(9, 6) NULL,
        gps_destino_utc datetime2(3) NULL,
        -- ...o alguien de fuera
        placa_externa nvarchar(15) NULL,
        receptor nvarchar(150) NULL,
        documento nvarchar(20) NULL,
        agencia nvarchar(150) NULL,
        comprobante nvarchar(60) NULL,
        registrado_por nvarchar(128) NOT NULL,
        registrado_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_Trasbordo_Registrado DEFAULT SYSUTCDATETIME(),
        -- Lo que confirma desde la app el chofer que recibe
        recibido_conforme bit NULL,
        recibido_nota nvarchar(500) NULL,
        recibido_por nvarchar(128) NULL,
        recibido_utc datetime2(3) NULL,
        anulado_por nvarchar(128) NULL,
        anulado_utc datetime2(3) NULL,
        motivo_anulacion nvarchar(300) NULL,
        CONSTRAINT CK_Distribucion_Trasbordo_Receptor CHECK (
            (tipo = 'PROPIO' AND id_despacho_destino IS NOT NULL AND id_vehiculo_destino IS NOT NULL AND id_vehiculo_destino <> id_vehiculo_origen)
            OR (tipo = 'CLIENTE' AND placa_externa IS NOT NULL AND receptor IS NOT NULL AND id_vehiculo_destino IS NULL)
            OR (tipo = 'AGENCIA' AND agencia IS NOT NULL AND id_vehiculo_destino IS NULL))
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Distribucion_Trasbordo_Fecha' AND object_id = OBJECT_ID('dbo.Distribucion_Trasbordo'))
    CREATE INDEX IX_Distribucion_Trasbordo_Fecha ON dbo.Distribucion_Trasbordo (fecha_despacho);
GO
IF OBJECT_ID('dbo.Distribucion_TrasbordoPedido', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_TrasbordoPedido (
        id_trasbordo int NOT NULL CONSTRAINT FK_Distribucion_TrasbordoPedido_Trasbordo REFERENCES dbo.Distribucion_Trasbordo (id_trasbordo),
        id_pedido_erp int NOT NULL,
        -- Copia de lo que decía el ERP ese día, para los resúmenes por zona
        numero nvarchar(30) NULL,
        cliente nvarchar(200) NULL,
        zona nvarchar(120) NULL,
        peso_neto decimal(19, 3) NULL,
        CONSTRAINT PK_Distribucion_TrasbordoPedido PRIMARY KEY (id_trasbordo, id_pedido_erp)
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Distribucion_TrasbordoPedido_Pedido' AND object_id = OBJECT_ID('dbo.Distribucion_TrasbordoPedido'))
    CREATE INDEX IX_Distribucion_TrasbordoPedido_Pedido ON dbo.Distribucion_TrasbordoPedido (id_pedido_erp);
GO
IF OBJECT_ID('dbo.Distribucion_TrasbordoFoto', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_TrasbordoFoto (
        id_foto uniqueidentifier NOT NULL CONSTRAINT PK_Distribucion_TrasbordoFoto PRIMARY KEY,
        id_trasbordo int NOT NULL CONSTRAINT FK_Distribucion_TrasbordoFoto_Trasbordo REFERENCES dbo.Distribucion_Trasbordo (id_trasbordo),
        tipo varchar(12) NOT NULL CONSTRAINT CK_Distribucion_TrasbordoFoto_Tipo CHECK (tipo IN ('ENTREGA', 'RECEPCION', 'MERCADERIA', 'GUIA', 'COMPROBANTE')),
        origen varchar(3) NOT NULL CONSTRAINT CK_Distribucion_TrasbordoFoto_Origen CHECK (origen IN ('WEB', 'APP')),
        subida_por nvarchar(128) NOT NULL,
        subida_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_TrasbordoFoto_Subida DEFAULT SYSUTCDATETIME(),
        -- Solo desde la app: cuándo y dónde se tomó
        tomada_utc datetime2(3) NULL,
        latitud decimal(9, 6) NULL,
        longitud decimal(9, 6) NULL
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_Distribucion_TrasbordoFoto_Trasbordo' AND object_id = OBJECT_ID('dbo.Distribucion_TrasbordoFoto'))
    CREATE INDEX IX_Distribucion_TrasbordoFoto_Trasbordo ON dbo.Distribucion_TrasbordoFoto (id_trasbordo);
GO
-- Comprobación: debe decir LISTO
SELECT CASE WHEN OBJECT_ID('dbo.Distribucion_PedidoTrasbordo', 'U') IS NOT NULL AND OBJECT_ID('dbo.Distribucion_Trasbordo', 'U') IS NOT NULL
    AND OBJECT_ID('dbo.Distribucion_TrasbordoPedido', 'U') IS NOT NULL AND OBJECT_ID('dbo.Distribucion_TrasbordoFoto', 'U') IS NOT NULL
    THEN 'LISTO' ELSE 'REVISAR' END AS trasbordos;
GO
