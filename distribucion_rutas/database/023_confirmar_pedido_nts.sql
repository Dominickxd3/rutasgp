/* Relación validada por un operador contra evidencia de despacho. */
IF DB_NAME() <> N'DB_GP_DistribucionML'
    THROW 50910, 'Ejecute el script en DB_GP_DistribucionML.', 1;
GO
IF OBJECT_ID(N'dbo.Distribucion_PedidoNTSConfirmada', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Distribucion_PedidoNTSConfirmada (
        empresa char(3) NOT NULL,
        id_pedido_erp int NOT NULL,
        id_nota_erp int NOT NULL,
        evidencia nvarchar(500) NOT NULL,
        usuario_validacion nvarchar(128) NOT NULL,
        fecha_validacion_utc datetime2(3) NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT PK_Distribucion_PedidoNTSConfirmada
            PRIMARY KEY (empresa,id_pedido_erp,id_nota_erp)
    );
END;
GO
IF OBJECT_ID(N'dbo.sp_ConfirmarPedidoNTS', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.sp_ConfirmarPedidoNTS AS RETURN 0;');
GO
ALTER PROCEDURE dbo.sp_ConfirmarPedidoNTS
    @Pedido int,
    @NTS int,
    @Usuario nvarchar(128),
    @Evidencia nvarchar(500),
    @SoloValidar bit = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @Pedido IS NULL OR @Pedido<=0 OR @NTS IS NULL OR @NTS<=0
        OR NULLIF(LTRIM(RTRIM(@Usuario)),N'') IS NULL
        OR NULLIF(LTRIM(RTRIM(@Evidencia)),N'') IS NULL OR @SoloValidar IS NULL
        THROW 50911, 'Indique pedido, NTS, usuario y evidencia.', 1;

    CREATE TABLE #Verificacion (pedido_activo bit, nts_activa bit);
    DECLARE @Consulta nvarchar(max)=N'SELECT
        CAST(CASE WHEN EXISTS (SELECT 1 FROM dbGP_2024_GP.dbo.FA001020 p
            WHERE p.id_pvt=' + CONVERT(varchar(11),@Pedido) + N'
            AND p.emp_codigo=''003'' AND p.st_anulado=''0'') THEN 1 ELSE 0 END AS bit),
        CAST(CASE WHEN EXISTS (SELECT 1 FROM dbGP_2024_GP.dbo.LO001030 n
            JOIN dbGP_2024_GP.dbo.MA001180 a ON a.id_almacen=n.id_almacen
            WHERE n.id_nota=' + CONVERT(varchar(11),@NTS) + N'
            AND a.emp_codigo=''003'' AND n.not_tipmov=''NTS''
            AND n.not_tipope=''VEN'' AND n.st_anulado=''0'') THEN 1 ELSE 0 END AS bit)';
    DECLARE @Sql nvarchar(max)=N'INSERT #Verificacion SELECT * FROM OPENQUERY([10.10.1.3,8670],'''
        + REPLACE(@Consulta,'''','''''') + N''');';
    EXEC sys.sp_executesql @Sql;

    IF NOT EXISTS (SELECT 1 FROM #Verificacion WHERE pedido_activo=1 AND nts_activa=1)
        THROW 50912, 'Se requiere un pedido activo y una NTS activa de venta de la empresa 003.', 1;

    IF @SoloValidar=1
    BEGIN
        SELECT @Pedido AS id_pedido_erp,@NTS AS id_nota_erp,
            CONVERT(bit,0) AS guardado,N'REFERENCIAS_VALIDAS' AS resultado;
        RETURN;
    END;

    BEGIN TRANSACTION;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Distribucion_PedidoNTSConfirmada WITH (UPDLOCK,HOLDLOCK)
        WHERE empresa='003' AND id_pedido_erp=@Pedido AND id_nota_erp=@NTS
    )
        INSERT dbo.Distribucion_PedidoNTSConfirmada
            (empresa,id_pedido_erp,id_nota_erp,evidencia,usuario_validacion)
        VALUES ('003',@Pedido,@NTS,LTRIM(RTRIM(@Evidencia)),LTRIM(RTRIM(@Usuario)));
    COMMIT;

    SELECT empresa,id_pedido_erp,id_nota_erp,evidencia,usuario_validacion,
        fecha_validacion_utc,CONVERT(bit,1) AS guardado
    FROM dbo.Distribucion_PedidoNTSConfirmada
    WHERE empresa='003' AND id_pedido_erp=@Pedido AND id_nota_erp=@NTS;
END;
GO
