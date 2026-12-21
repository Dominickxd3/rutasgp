IF DB_NAME() <> N'DB_GP_DistribucionML'
    THROW 50920, 'Ejecute en DB_GP_DistribucionML.', 1;
GO

IF OBJECT_ID(N'dbo.Distribucion_CargaPedido', N'U') IS NULL
    CREATE TABLE dbo.Distribucion_CargaPedido (
        id_pedido_erp int NOT NULL PRIMARY KEY,
        id_vehiculo int NOT NULL REFERENCES dbo.Vehiculos(id_vehiculo),
        usuario nvarchar(128) NOT NULL,
        fecha_utc datetime2(3) NOT NULL
    );

IF COL_LENGTH(N'dbo.Distribucion_CargaPedido', N'peso_confirmado') IS NULL
    ALTER TABLE dbo.Distribucion_CargaPedido ADD peso_confirmado decimal(19,3) NULL;

IF OBJECT_ID(N'dbo.Distribucion_CargaPedidoHistorial', N'U') IS NULL
    CREATE TABLE dbo.Distribucion_CargaPedidoHistorial (
        id bigint IDENTITY PRIMARY KEY,
        id_pedido_erp int NOT NULL,
        id_vehiculo_anterior int NULL,
        id_vehiculo_nuevo int NULL,
        usuario nvarchar(128) NOT NULL,
        fecha_utc datetime2(3) NOT NULL
    );

IF OBJECT_ID(N'dbo.Distribucion_PedidoAnulado', N'U') IS NULL
    CREATE TABLE dbo.Distribucion_PedidoAnulado (
        id_pedido_erp int NOT NULL PRIMARY KEY,
        numero char(5) NULL,
        fecha_pedido char(8) NULL,
        id_cliente int NULL,
        peso_neto decimal(19,3) NULL,
        id_vehiculo_anterior int NULL,
        fecha_deteccion_utc datetime2(3) NOT NULL
    );
GO

IF OBJECT_ID(N'dbo.sp_ConsultarDespachoCamara', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.sp_ConsultarDespachoCamara AS RETURN 0;');
GO
ALTER PROCEDURE dbo.sp_ConsultarDespachoCamara
    @Desde date,
    @HastaExclusiva date,
    @Supervisor char(3)=NULL,
    @GrupoCliente char(3)=NULL,
    @Ruta char(3)=NULL, @SoloListos bit=1
AS
BEGIN
    SET NOCOUNT ON;
    IF @Desde IS NULL OR @HastaExclusiva IS NULL OR @HastaExclusiva<=@Desde
        OR DATEDIFF(day,@Desde,@HastaExclusiva)>7
        THROW 50921, 'Seleccione un intervalo de uno a siete días.', 1;

    CREATE TABLE #P (
        id_pedido int PRIMARY KEY, numero char(5), fecha char(8), id_almacen int,
        grupo_pedido char(6), id_cliente int, nro_envio varchar(3),
        supervisor char(3), grupo_cliente char(3), ruta_cliente char(3),
        ruta_entrega varchar(12), tiene_peso bit, peso_neto decimal(19,3), estado_erp char(1)
    );

    DECLARE @Remoto nvarchar(max)=N'
        SELECT p.id_pvt,p.pvt_numero,p.pvt_fecreg,p.id_almacen,p.gru_codigo,p.id_analit,
            NULLIF(LTRIM(RTRIM(p.Nro_envio)),''''),c.cod_vende2,c.cod_grupo,c.cod_ruta,
            entrega.ruta,
            CONVERT(bit,CASE WHEN peso.total>0 THEN 1 ELSE 0 END),
            peso.total,p.st_anulado
        FROM dbGP_2024_GP.dbo.FA001020 p
        LEFT JOIN dbGP_2024_GP.dbo.MA001090 c ON c.Id_Analit=p.id_analit
        OUTER APPLY (
            SELECT CASE WHEN COUNT(DISTINCT NULLIF(RTRIM(a.cod_ruta),''''))=1
                THEN MAX(NULLIF(RTRIM(a.cod_ruta),'''')) END AS ruta
            FROM dbGP_2024_GP.dbo.MA001092 a
            WHERE a.Id_analit=p.id_analit AND a.Ana_DirCod=p.ana_dircod
        ) entrega
        OUTER APPLY (
            SELECT CONVERT(decimal(19,3),SUM(w.Pes_Neto)) AS total
            FROM dbGP_2024_GP.dbo.FA001021 d
            JOIN dbGP_2024_GP.dbo.FA001022 w ON w.id_pvtdet=d.id_pvtdet
            WHERE d.id_pvt=p.id_pvt
        ) peso
        WHERE p.emp_codigo=''003''
            AND p.pvt_fecreg>=''@D1'' AND p.pvt_fecreg<''@D2'';';
    SET @Remoto=REPLACE(REPLACE(@Remoto,'@D1',CONVERT(char(8),@Desde,112)),
        '@D2',CONVERT(char(8),@HastaExclusiva,112));
    DECLARE @Sql nvarchar(max)=N'INSERT #P SELECT * FROM OPENQUERY([10.10.1.3,8670],'''
        + REPLACE(@Remoto,'''','''''') + N''');';
    EXEC sys.sp_executesql @Sql;

    /* Comprueba también cargas de fechas distintas a la bandeja consultada. */
    CREATE TABLE #CargasFueraDelRango (id int PRIMARY KEY);
    INSERT #CargasFueraDelRango
    SELECT c.id_pedido_erp FROM dbo.Distribucion_CargaPedido c
    WHERE NOT EXISTS (SELECT 1 FROM #P p WHERE p.id_pedido=c.id_pedido_erp);

    WHILE EXISTS (SELECT 1 FROM #CargasFueraDelRango)
    BEGIN
        DECLARE @Corte int,@IdsCarga nvarchar(max);
        SELECT @Corte=MAX(x.id) FROM (
            SELECT TOP (200) id FROM #CargasFueraDelRango ORDER BY id
        ) x;
        SET @IdsCarga=STUFF((
            SELECT N','+CONVERT(nvarchar(11),id) FROM #CargasFueraDelRango
            WHERE id<=@Corte ORDER BY id FOR XML PATH(''),TYPE
        ).value('.','nvarchar(max)'),1,1,N'');
        SET @Remoto=N'SELECT id_pvt,pvt_numero,pvt_fecreg,id_analit,st_anulado
            FROM dbGP_2024_GP.dbo.FA001020 WHERE emp_codigo=''003'' AND st_anulado=''1''
            AND id_pvt IN ('+@IdsCarga+N')';
        SET @Sql=N'INSERT #P (id_pedido,numero,fecha,id_cliente,estado_erp)
            SELECT * FROM OPENQUERY([10.10.1.3,8670],'''
            +REPLACE(@Remoto,'''','''''')+N''');';
        EXEC sys.sp_executesql @Sql;
        DELETE #CargasFueraDelRango WHERE id<=@Corte;
    END;

    /* Solo se actúa ante la marca explícita de anulación del ERP. */
    SET XACT_ABORT ON;
    DECLARE @Detectado datetime2(3)=SYSUTCDATETIME();
    BEGIN TRANSACTION;
    INSERT dbo.Distribucion_PedidoAnulado
        (id_pedido_erp,numero,fecha_pedido,id_cliente,peso_neto,id_vehiculo_anterior,fecha_deteccion_utc)
    SELECT p.id_pedido,p.numero,p.fecha,p.id_cliente,p.peso_neto,c.id_vehiculo,@Detectado
    FROM #P p
    LEFT JOIN dbo.Distribucion_CargaPedido c WITH (UPDLOCK,HOLDLOCK)
        ON c.id_pedido_erp=p.id_pedido
    WHERE p.estado_erp='1'
        AND NOT EXISTS (
            SELECT 1 FROM dbo.Distribucion_PedidoAnulado a WITH (UPDLOCK,HOLDLOCK)
            WHERE a.id_pedido_erp=p.id_pedido
        );

    UPDATE a SET id_vehiculo_anterior=c.id_vehiculo,fecha_deteccion_utc=@Detectado,
        numero=p.numero,fecha_pedido=p.fecha,id_cliente=p.id_cliente,peso_neto=p.peso_neto
    FROM dbo.Distribucion_PedidoAnulado a
    JOIN #P p ON p.id_pedido=a.id_pedido_erp AND p.estado_erp='1'
    JOIN dbo.Distribucion_CargaPedido c ON c.id_pedido_erp=p.id_pedido;

    DELETE c
    OUTPUT deleted.id_pedido_erp,deleted.id_vehiculo,NULL,N'ERP: pedido anulado',@Detectado
    INTO dbo.Distribucion_CargaPedidoHistorial
        (id_pedido_erp,id_vehiculo_anterior,id_vehiculo_nuevo,usuario,fecha_utc)
    FROM dbo.Distribucion_CargaPedido c
    JOIN #P p ON p.id_pedido=c.id_pedido_erp AND p.estado_erp='1';
    COMMIT;

    ;WITH Notas AS (
        SELECT n.id_pedido_erp,COUNT(*) AS cantidad,MIN(n.id_nota_erp) AS id_nota
        FROM dbo.Distribucion_PedidoNTSConfirmada n
        JOIN #P p ON p.id_pedido=n.id_pedido_erp
        WHERE n.empresa='003'
        GROUP BY n.id_pedido_erp
    )
    SELECT p.*,
        CONVERT(bit,CASE WHEN p.estado_erp='0' AND p.tiene_peso=1 THEN 1 ELSE 0 END) AS puede_cargar,
        CASE WHEN p.estado_erp IS NULL OR p.estado_erp<>'0' THEN 'NO_ACTIVO_ERP'
             WHEN p.tiene_peso=0 THEN 'SIN_PESO'
             ELSE 'LISTO' END AS estado_preparacion,
        COALESCE(n.cantidad,0) AS nts_confirmadas,
        CASE WHEN n.cantidad=1 THEN n.id_nota END AS id_nts_confirmada,
        carga.id_vehiculo,v.placa,carga.fecha_utc AS carga_confirmada_utc,
        carga.peso_confirmado AS peso_al_confirmar_carga,
        CONVERT(bit,CASE WHEN carga.id_pedido_erp IS NOT NULL AND p.estado_erp='1'
            THEN 1 ELSE 0 END) AS pedido_anulado,
        CASE WHEN carga.id_pedido_erp IS NOT NULL AND p.estado_erp='1'
            THEN N'Pedido anulado' END AS notificacion,
        COUNT(*) OVER (PARTITION BY p.fecha,p.id_almacen,p.grupo_pedido,p.id_cliente,p.nro_envio,
            CASE WHEN p.nro_envio IS NULL OR p.id_cliente IS NULL THEN p.id_pedido END) AS pedidos_visibles_en_camara
    FROM #P p
    LEFT JOIN Notas n ON n.id_pedido_erp=p.id_pedido
    LEFT JOIN dbo.Distribucion_CargaPedido carga ON carga.id_pedido_erp=p.id_pedido
    LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo=carga.id_vehiculo
    WHERE (p.estado_erp IS NULL OR p.estado_erp<>'1')
      AND (carga.id_pedido_erp IS NOT NULL OR
           (p.estado_erp='0' AND (@SoloListos=0 OR p.tiene_peso=1)))
      AND (@Supervisor IS NULL OR p.supervisor=@Supervisor)
      AND (@GrupoCliente IS NULL OR p.grupo_cliente=@GrupoCliente)
      AND (@Ruta IS NULL OR COALESCE(
          CASE WHEN LEFT(p.ruta_entrega,3)='094' THEN SUBSTRING(p.ruta_entrega,4,3) END,
          p.ruta_cliente)=@Ruta)
    ORDER BY p.fecha,p.id_almacen,p.grupo_pedido,p.id_cliente,p.nro_envio,p.id_pedido;
END;
GO

IF OBJECT_ID(N'dbo.sp_RegistrarCargaPedidos', N'P') IS NULL
    EXEC(N'CREATE PROCEDURE dbo.sp_RegistrarCargaPedidos AS RETURN 0;');
GO
ALTER PROCEDURE dbo.sp_RegistrarCargaPedidos
    @Pedidos xml,
    @Vehiculo int,
    @Usuario nvarchar(128),
    @VehiculoAnterior int=NULL,
    @SoloValidar bit=1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    IF @Pedidos IS NULL OR @Pedidos.exist('/pedidos/id')=0
        OR NULLIF(LTRIM(RTRIM(@Usuario)),N'') IS NULL OR @SoloValidar IS NULL
        OR (@Vehiculo IS NULL AND @VehiculoAnterior IS NULL)
        THROW 50922, 'Indique los pedidos, el usuario y el vehículo correspondiente.', 1;

    DECLARE @Ids TABLE (id int NULL);
    INSERT @Ids SELECT TRY_CONVERT(int,x.item.value('(text())[1]','nvarchar(100)'))
    FROM @Pedidos.nodes('/pedidos/id') x(item);
    IF (SELECT COUNT(*) FROM @Ids)>100 OR EXISTS (SELECT 1 FROM @Ids WHERE id IS NULL OR id<=0)
        OR (SELECT COUNT(*) FROM @Ids)<>(SELECT COUNT(DISTINCT id) FROM @Ids)
        THROW 50923, 'Seleccione de uno a cien pedidos distintos con identificadores válidos.', 1;

    IF @Vehiculo IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM dbo.Vehiculos WHERE id_vehiculo=@Vehiculo AND activo=1
    )
        THROW 50924, 'El vehículo seleccionado no está activo.', 1;

    CREATE TABLE #Validados (id int PRIMARY KEY, peso_neto decimal(19,3));

    /* El cierre permite retirar también pedidos que el ERP anuló durante la salida. */
    IF @Vehiculo IS NOT NULL
    BEGIN
        DECLARE @Lista nvarchar(max)=STUFF((
            SELECT N','+CONVERT(nvarchar(11),id) FROM @Ids ORDER BY id FOR XML PATH(''),TYPE
        ).value('.','nvarchar(max)'),1,1,N'');
        DECLARE @Remoto nvarchar(max)=N'
            SELECT p.id_pvt,
                (SELECT CONVERT(decimal(19,3),SUM(w.Pes_Neto))
                    FROM dbGP_2024_GP.dbo.FA001021 d
                    JOIN dbGP_2024_GP.dbo.FA001022 w ON w.id_pvtdet=d.id_pvtdet
                    WHERE d.id_pvt=p.id_pvt)
            FROM dbGP_2024_GP.dbo.FA001020 p
            WHERE p.emp_codigo=''003'' AND p.st_anulado=''0'' AND p.id_pvt IN ('+@Lista+N')';

        DECLARE @Sql nvarchar(max)=N'INSERT #Validados SELECT * FROM OPENQUERY([10.10.1.3,8670],'''
            +REPLACE(@Remoto,'''','''''')+N''');';
        EXEC sys.sp_executesql @Sql;
        IF (SELECT COUNT(*) FROM #Validados)<>(SELECT COUNT(*) FROM @Ids)
            THROW 50925, 'Uno o más pedidos no existen o no están activos en el ERP.', 1;
        IF EXISTS (SELECT 1 FROM #Validados WHERE peso_neto IS NULL OR peso_neto<=0)
            THROW 50927, 'No se puede confirmar la carga de un pedido sin peso neto positivo.', 1;
    END;

    BEGIN TRANSACTION;
    IF @Vehiculo IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM dbo.Vehiculos WITH (UPDLOCK,HOLDLOCK)
        WHERE id_vehiculo=@Vehiculo AND activo=1
    )
        THROW 50924, 'El vehículo seleccionado no está activo.', 1;

    IF EXISTS (
        SELECT 1 FROM @Ids i
        LEFT JOIN dbo.Distribucion_CargaPedido c WITH (UPDLOCK,HOLDLOCK) ON c.id_pedido_erp=i.id
        WHERE (@Vehiculo IS NULL AND c.id_vehiculo IS NOT NULL AND c.id_vehiculo<>@VehiculoAnterior)
           OR (@Vehiculo IS NOT NULL AND c.id_vehiculo IS NOT NULL
               AND c.id_vehiculo<>@Vehiculo
               AND (@VehiculoAnterior IS NULL OR c.id_vehiculo<>@VehiculoAnterior))
           OR (@Vehiculo IS NOT NULL AND @VehiculoAnterior IS NOT NULL AND c.id_vehiculo IS NULL)
    )
        THROW 50926, 'La asignación cambió o pertenece a otro camión. Actualice la selección.', 1;

    IF @SoloValidar=0
    BEGIN
        DECLARE @Ahora datetime2(3)=SYSUTCDATETIME();
        IF @Vehiculo IS NULL
            DELETE c
            OUTPUT deleted.id_pedido_erp,deleted.id_vehiculo,NULL,@Usuario,@Ahora
            INTO dbo.Distribucion_CargaPedidoHistorial
                (id_pedido_erp,id_vehiculo_anterior,id_vehiculo_nuevo,usuario,fecha_utc)
            FROM dbo.Distribucion_CargaPedido c JOIN @Ids i ON i.id=c.id_pedido_erp;
        ELSE
        BEGIN
            UPDATE c SET id_vehiculo=@Vehiculo,usuario=@Usuario,fecha_utc=@Ahora,peso_confirmado=erp.peso_neto
            OUTPUT inserted.id_pedido_erp,deleted.id_vehiculo,inserted.id_vehiculo,@Usuario,@Ahora
            INTO dbo.Distribucion_CargaPedidoHistorial
                (id_pedido_erp,id_vehiculo_anterior,id_vehiculo_nuevo,usuario,fecha_utc)
            FROM dbo.Distribucion_CargaPedido c JOIN #Validados erp ON erp.id=c.id_pedido_erp
            WHERE c.id_vehiculo<>@Vehiculo;
            INSERT dbo.Distribucion_CargaPedido (id_pedido_erp,id_vehiculo,usuario,fecha_utc,peso_confirmado)
            OUTPUT inserted.id_pedido_erp,NULL,inserted.id_vehiculo,@Usuario,@Ahora
            INTO dbo.Distribucion_CargaPedidoHistorial
                (id_pedido_erp,id_vehiculo_anterior,id_vehiculo_nuevo,usuario,fecha_utc)
            SELECT i.id,@Vehiculo,@Usuario,@Ahora,i.peso_neto FROM #Validados i
            WHERE NOT EXISTS (SELECT 1 FROM dbo.Distribucion_CargaPedido c WHERE c.id_pedido_erp=i.id);
        END;
    END;
    COMMIT;

    SELECT i.id AS id_pedido_erp,c.id_vehiculo,c.fecha_utc,@SoloValidar AS solo_validado
    FROM @Ids i LEFT JOIN dbo.Distribucion_CargaPedido c ON c.id_pedido_erp=i.id ORDER BY i.id;
END;
GO

IF OBJECT_ID(N'dbo.vDistribucion_CargaPorVehiculo',N'V') IS NULL
    EXEC(N'CREATE VIEW dbo.vDistribucion_CargaPorVehiculo AS SELECT 0 AS marcador;');
GO
ALTER VIEW dbo.vDistribucion_CargaPorVehiculo
AS
SELECT v.id_vehiculo,v.placa,v.activo,COUNT(c.id_pedido_erp) AS pedidos_a_bordo
FROM dbo.Vehiculos v LEFT JOIN dbo.Distribucion_CargaPedido c ON c.id_vehiculo=v.id_vehiculo
GROUP BY v.id_vehiculo,v.placa,v.activo;
GO

IF OBJECT_ID(N'dbo.vDistribucion_PedidosAnulados',N'V') IS NULL
    EXEC(N'CREATE VIEW dbo.vDistribucion_PedidosAnulados AS SELECT 0 AS marcador;');
GO
ALTER VIEW dbo.vDistribucion_PedidosAnulados
AS
SELECT a.id_pedido_erp,a.numero,a.fecha_pedido,a.id_cliente,a.peso_neto,
    a.id_vehiculo_anterior,v.placa AS placa_anterior,a.fecha_deteccion_utc,
    N'Pedido anulado' AS notificacion
FROM dbo.Distribucion_PedidoAnulado a
LEFT JOIN dbo.Vehiculos v ON v.id_vehiculo=a.id_vehiculo_anterior;
GO