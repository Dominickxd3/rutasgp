/*
  En DB_GP_DistribucionML. La consulta lee el ERP por el linked server.
  Devuelve una fila por pedido activo. Las sugerencias nunca confirman
  una NTS ni una asignación de vehículo.
*/
IF DB_NAME() <> N'DB_GP_DistribucionML'
    THROW 50900, 'Ejecute el script en DB_GP_DistribucionML.', 1;
GO

IF OBJECT_ID(N'dbo.sp_ConsultarConciliacionPedidoNTS', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.sp_ConsultarConciliacionPedidoNTS AS RETURN 0;');
GO

ALTER PROCEDURE dbo.sp_ConsultarConciliacionPedidoNTS
    @Desde date,
    @HastaExclusiva date
AS
BEGIN
    SET NOCOUNT ON;

    IF @Desde IS NULL OR @HastaExclusiva IS NULL
        OR @HastaExclusiva <= @Desde OR DATEDIFF(day, @Desde, @HastaExclusiva) > 7
        THROW 50901, 'Seleccione de uno a siete días con fin exclusivo.', 1;

    IF NOT EXISTS (
        SELECT 1 FROM sys.servers WHERE name = N'10.10.1.3,8670' AND is_data_access_enabled = 1
    )
        THROW 50902, 'El linked server del ERP no está disponible.', 1;

    CREATE TABLE #Pedidos (
        id_pedido int PRIMARY KEY,
        numero char(5),
        fecha_pedido char(8),
        id_cliente int,
        tipo_cliente char(6),
        cod_supervisor char(3),
        cod_grupo char(3),
        cod_ruta char(3),
        tiene_peso bit,
        peso_marcado_generado bit
    );

    DECLARE @Remoto nvarchar(max) = N'
        SELECT p.id_pvt,p.pvt_numero,p.pvt_fecreg,p.id_analit,c.CodTipoCliente,
            c.cod_vende2,c.cod_grupo,c.cod_ruta,
            CONVERT(bit, COALESCE(peso.tiene_peso,0)),
            CONVERT(bit, COALESCE(peso.marcado_generado,0))
        FROM dbGP_2024_GP.dbo.FA001020 p
        LEFT JOIN dbGP_2024_GP.dbo.MA001090 c ON c.Id_Analit=p.id_analit
        OUTER APPLY (
            SELECT MAX(CASE WHEN w.Pes_Neto>0 THEN 1 ELSE 0 END) tiene_peso,
                MAX(CASE WHEN w.Pes_Neto>0 AND w.st_item=''1'' THEN 1 ELSE 0 END) marcado_generado
            FROM dbGP_2024_GP.dbo.FA001021 d
            JOIN dbGP_2024_GP.dbo.FA001022 w ON w.id_pvtdet=d.id_pvtdet
            WHERE d.id_pvt=p.id_pvt
        ) peso
        WHERE p.emp_codigo=''003'' AND p.st_anulado=''0''
          AND p.pvt_fecreg>=''@D1'' AND p.pvt_fecreg<''@D2'';';
    SET @Remoto=REPLACE(REPLACE(@Remoto, '@D1', CONVERT(char(8),@Desde,112)),
        '@D2', CONVERT(char(8),@HastaExclusiva,112));
    DECLARE @Sql nvarchar(max)=N'INSERT #Pedidos SELECT * FROM OPENQUERY([10.10.1.3,8670],'''
        + REPLACE(@Remoto,'''','''''') + N''');';
    EXEC sys.sp_executesql @Sql;

    ;WITH Confirmados AS (
        SELECT v.id_pedido_erp, COUNT(DISTINCT v.id_guia_erp) AS cantidad,
            MIN(v.id_guia_erp) AS primera_guia
        FROM dbo.Distribucion_PedidoDocumento v
        JOIN #Pedidos p ON p.id_pedido=v.id_pedido_erp
        WHERE v.empresa='003' AND v.estado='CONFIRMADO'
        GROUP BY v.id_pedido_erp
    ), Historico AS (
        SELECT n.*, COUNT(*) OVER (PARTITION BY n.id_pedido_erp) AS cantidad,
            ROW_NUMBER() OVER (PARTITION BY n.id_pedido_erp
                ORDER BY n.fecha_sincronizacion_utc DESC, n.id_nota_erp DESC) AS fila
        FROM dbo.ERP_PedidoNTS n
        JOIN #Pedidos p ON p.id_pedido=n.id_pedido_erp AND p.fecha_pedido=n.fecha_pedido
        WHERE n.empresa='003' AND n.id_nota_erp IS NOT NULL
    )
    SELECT p.id_pedido,p.numero,p.fecha_pedido,p.id_cliente,p.tipo_cliente,
        p.cod_supervisor,p.cod_grupo,p.cod_ruta,
        p.tiene_peso,p.peso_marcado_generado,
        COALESCE(c.cantidad,0) AS guias_confirmadas,
        CASE WHEN c.cantidad=1 THEN c.primera_guia END AS id_guia_confirmada,
        h.id_nota_erp AS id_nts_candidata,h.fecha_nts,h.tipo_operacion,h.regla_enlace,h.cuadre,
        h.seg_pesaje_a_nts,h.fecha_sincronizacion_utc,
        CASE
            WHEN h.id_nota_erp IS NULL THEN 'SIN_CANDIDATA'
            WHEN h.cantidad<>1 OR h.tipo_operacion IS NULL OR h.tipo_operacion<>'VEN'
                OR h.regla_enlace IS NULL OR h.regla_enlace<>'EXACTA'
                OR h.cuadre<>'OK' OR h.seg_pesaje_a_nts IS NULL OR h.seg_pesaje_a_nts<0
                THEN 'REVISAR'
            ELSE 'CANDIDATA_VENTA'
        END AS estado_nts
    FROM #Pedidos p
    LEFT JOIN Confirmados c ON c.id_pedido_erp=p.id_pedido
    LEFT JOIN Historico h ON h.id_pedido_erp=p.id_pedido AND h.fila=1
    ORDER BY p.fecha_pedido,p.id_pedido;
END;
GO
