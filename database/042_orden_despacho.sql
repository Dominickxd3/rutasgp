/*
  042 - Orden de despacho: hora, chofer y auxiliar programados para cada camión.
  Crea dos tablas nuevas y vacías. No cambia ninguna tabla existente ni toca el ERP.
  Nada se borra: al cambiar o quitar una salida, la fila anterior se cierra (vigente = 0) con autor y hora.
  Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID('dbo.Distribucion_OrdenDespacho', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_OrdenDespacho (
        id_orden int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Distribucion_OrdenDespacho PRIMARY KEY,
        anio smallint NOT NULL,
        correlativo int NOT NULL,
        fecha_despacho date NOT NULL CONSTRAINT UQ_Distribucion_OrdenDespacho_Fecha UNIQUE,
        estado varchar(12) NOT NULL CONSTRAINT DF_Distribucion_OrdenDespacho_Estado DEFAULT 'BORRADOR'
            CONSTRAINT CK_Distribucion_OrdenDespacho_Estado CHECK (estado IN ('BORRADOR', 'CONFIRMADA')),
        creada_por nvarchar(128) NOT NULL,
        creada_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_OrdenDespacho_Creada DEFAULT SYSUTCDATETIME(),
        confirmada_por nvarchar(128) NULL,
        confirmada_utc datetime2(3) NULL,
        CONSTRAINT UQ_Distribucion_OrdenDespacho_Numero UNIQUE (anio, correlativo)
    );
GO
IF OBJECT_ID('dbo.Distribucion_SalidaProgramada', 'U') IS NULL
    CREATE TABLE dbo.Distribucion_SalidaProgramada (
        id_salida int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Distribucion_SalidaProgramada PRIMARY KEY,
        id_orden int NOT NULL CONSTRAINT FK_Distribucion_SalidaProgramada_Orden REFERENCES dbo.Distribucion_OrdenDespacho (id_orden),
        id_vehiculo int NOT NULL CONSTRAINT FK_Distribucion_SalidaProgramada_Vehiculo REFERENCES dbo.Vehiculos (id_vehiculo),
        hora_programada time(0) NOT NULL,
        id_chofer int NOT NULL,
        chofer nvarchar(200) NOT NULL,
        id_auxiliar int NULL,
        auxiliar nvarchar(200) NULL,
        vigente bit NOT NULL CONSTRAINT DF_Distribucion_SalidaProgramada_Vigente DEFAULT 1,
        registrada_por nvarchar(128) NOT NULL,
        registrada_utc datetime2(3) NOT NULL CONSTRAINT DF_Distribucion_SalidaProgramada_Registrada DEFAULT SYSUTCDATETIME(),
        cerrada_por nvarchar(128) NULL,
        cerrada_utc datetime2(3) NULL
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_Distribucion_SalidaProgramada_Vigente'
               AND object_id = OBJECT_ID('dbo.Distribucion_SalidaProgramada'))
    CREATE UNIQUE INDEX UX_Distribucion_SalidaProgramada_Vigente
        ON dbo.Distribucion_SalidaProgramada (id_orden, id_vehiculo) WHERE vigente = 1;
GO
