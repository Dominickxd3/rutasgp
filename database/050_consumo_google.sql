/*
  050 - Consumo de Google Maps y cambios de su clave.
    Mapas_ConsumoGoogle  cuántas consultas hizo esta web a Google, por día y por servicio.
    Mapas_CambioClave    quién cambió la clave y cuándo. Solo guarda sus últimos 4 caracteres.
  Crea dos tablas nuevas y vacías. No cambia ninguna tabla existente ni toca el ERP.
  Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
GO
IF OBJECT_ID('dbo.Mapas_ConsumoGoogle', 'U') IS NULL
    CREATE TABLE dbo.Mapas_ConsumoGoogle (
        dia date NOT NULL, -- Día de Google (hora del Pacífico), que es cuando renueva la cuota
        servicio varchar(12) NOT NULL,
        consultas int NOT NULL CONSTRAINT DF_Mapas_ConsumoGoogle_Consultas DEFAULT 0,
        rechazadas int NOT NULL CONSTRAINT DF_Mapas_ConsumoGoogle_Rechazadas DEFAULT 0,
        CONSTRAINT PK_Mapas_ConsumoGoogle PRIMARY KEY (dia, servicio),
        CONSTRAINT CK_Mapas_ConsumoGoogle_Servicio CHECK (servicio IN ('MAPA', 'TEXTO', 'CERCANAS'))
    );
GO
IF OBJECT_ID('dbo.Mapas_CambioClave', 'U') IS NULL
    CREATE TABLE dbo.Mapas_CambioClave (
        id_cambio int IDENTITY(1, 1) NOT NULL CONSTRAINT PK_Mapas_CambioClave PRIMARY KEY,
        termina_en char(4) NOT NULL,
        cambiado_por nvarchar(150) NOT NULL,
        cambiado_utc datetime2(3) NOT NULL CONSTRAINT DF_Mapas_CambioClave_Fecha DEFAULT SYSUTCDATETIME()
    );
GO
-- Comprobación: debe decir LISTO
SELECT CASE WHEN OBJECT_ID('dbo.Mapas_ConsumoGoogle', 'U') IS NOT NULL AND OBJECT_ID('dbo.Mapas_CambioClave', 'U') IS NOT NULL
    THEN 'LISTO' ELSE 'REVISAR' END AS consumo_google;
GO
