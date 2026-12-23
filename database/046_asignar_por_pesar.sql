/*
  046 - Asignar pedidos que todavía no se pesan, para planificar los días siguientes.
  Agrega a sp_RegistrarCargaPedidos el parámetro @PermitirSinPeso (0 = la regla de siempre: exige peso).
  Parte del procedimiento instalado y cambia solo esa regla; si no lo reconoce, no cambia nada.
  No modifica tablas ni datos, ni toca el ERP. Se puede ejecutar más de una vez. SQL Server 2014.
*/
USE DB_GP_DistribucionML;
GO
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
DECLARE @texto nvarchar(max) = OBJECT_DEFINITION(OBJECT_ID('dbo.sp_RegistrarCargaPedidos', 'P'));
IF @texto IS NULL
    THROW 50946, 'No existe dbo.sp_RegistrarCargaPedidos.', 1;
IF @texto NOT LIKE N'%@PermitirSinPeso%'
BEGIN
    DECLARE @crear nvarchar(100) = N'CREATE PROCEDURE dbo.sp_RegistrarCargaPedidos',
            @parametro nvarchar(100) = N'@SoloValidar bit=1',
            @regla nvarchar(200) = N'IF EXISTS (SELECT 1 FROM #Validados WHERE peso_neto IS NULL OR peso_neto<=0)';
    IF CHARINDEX(@crear, @texto) = 0 OR CHARINDEX(@parametro, @texto) = 0 OR CHARINDEX(@regla, @texto) = 0
        THROW 50947, 'El procedimiento instalado no es el esperado; no se cambió nada.', 1;
    SET @texto = REPLACE(@texto, @crear, N'ALTER PROCEDURE dbo.sp_RegistrarCargaPedidos');
    SET @texto = REPLACE(@texto, @parametro, @parametro + N',
    @PermitirSinPeso bit=0');
    SET @texto = REPLACE(@texto, @regla, REPLACE(@regla, N'IF EXISTS', N'IF ISNULL(@PermitirSinPeso,0)=0 AND EXISTS'));
    EXEC sys.sp_executesql @texto;
END;
GO
