import { ERP_LINKED_SERVER } from '../../../comun/erp/erp-server';

export const TABLA_ELEGIDOS = "SELECT CASE WHEN OBJECT_ID('dbo.Distribucion_PedidoPunto','U') IS NULL THEN 0 ELSE 1 END AS lista;";

/** `version_fila` cambia sola con cada edición o anulación; el total delata los que se borren. */
export const MARCA_PUNTOS = `SELECT CONCAT(COUNT(*), ':', CONVERT(varchar(20), MAX(CONVERT(binary(8), version_fila)), 1)) AS marca
  FROM DB_GP_Comercial.dbo.PuntosEntrega;`;

/** `clientes` y `pedidos` llegan como XML: SQL Server 2014 no tiene STRING_SPLIT. */
export const PUNTOS_DE_CLIENTES = `
  DECLARE @x xml = @clientes;
  SELECT p.id_punto AS id, c.id_cliente_erp AS clientId, p.nombre AS name, p.direccion AS address, p.distrito AS district,
    p.referencia AS reference, p.horario AS schedule, CONVERT(float, p.latitud) AS latitude, CONVERT(float, p.longitud) AS longitude,
    p.estado AS status, NULLIF(RTRIM(p.cod_local), '') AS localCode
  FROM DB_GP_Comercial.dbo.PuntosEntrega p
  JOIN DB_GP_Comercial.dbo.ClientesERP c ON c.id_cliente = p.id_cliente
  WHERE p.activo = 1 AND c.id_cliente_erp IN (SELECT n.value('.', 'int') FROM @x.nodes('/i') t(n))
  ORDER BY p.nombre, p.id_punto;`;

export const ELEGIDOS = `
  DECLARE @x xml = @pedidos;
  SELECT id_pedido_erp AS pedido, id_punto AS punto FROM dbo.Distribucion_PedidoPunto
  WHERE vigente = 1 AND id_pedido_erp IN (SELECT n.value('.', 'int') FROM @x.nodes('/i') t(n));`;

/** Cierra lo elegido antes y, si hay punto nuevo, lo guarda. */
export const GUARDAR_ELEGIDO = `
  SET XACT_ABORT ON;
  DECLARE @x xml = @pedidos;
  DECLARE @ids TABLE (id int PRIMARY KEY);
  INSERT @ids SELECT n.value('.', 'int') FROM @x.nodes('/i') t(n);
  BEGIN TRANSACTION;
  UPDATE d SET vigente = 0, cerrado_por = @autor, cerrado_utc = SYSUTCDATETIME()
  FROM dbo.Distribucion_PedidoPunto d WITH (UPDLOCK, HOLDLOCK) JOIN @ids i ON i.id = d.id_pedido_erp WHERE d.vigente = 1;
  IF @punto IS NOT NULL
    INSERT dbo.Distribucion_PedidoPunto (id_pedido_erp, id_punto, elegido_por) SELECT id, @punto, @autor FROM @ids;
  COMMIT;`;

/** Lugar de entrega de los pedidos en el ERP (solo SELECT). `filtro` solo lleva dígitos ya validados. */
function lugares(filtro: string): string {
  const consulta = `SELECT p.id_pvt, p.id_analit, NULLIF(RTRIM(p.ana_dircod),'') AS local,
      (SELECT COUNT(*) FROM dbGP_2024_GP.dbo.MA001092 z WHERE z.Id_analit=p.id_analit AND z.st_anulado='0') AS locales,
      COALESCE(NULLIF(RTRIM(e.Ana_DirGui),''), NULLIF(RTRIM(e.Ana_DirDes),''), NULLIF(RTRIM(c.Ana_DirGui),''), NULLIF(RTRIM(c.ana_direcc1),'')) AS direccion,
      CASE WHEN u.Id_Dist<>'00' THEN RTRIM(u.ds_Nombre) END AS distrito, NULLIF(RTRIM(p.pvt_observ),'') AS observacion
    FROM dbGP_2024_GP.dbo.FA001020 p
    LEFT JOIN dbGP_2024_GP.dbo.MA001090 c ON c.Id_Analit=p.id_analit
    OUTER APPLY (SELECT TOP (1) a.Ana_DirGui, a.Ana_DirDes, a.id_Ubigeo FROM dbGP_2024_GP.dbo.MA001092 a
      WHERE a.Id_analit=p.id_analit AND a.Ana_DirCod=p.ana_dircod) e
    LEFT JOIN dbGP_2024_GP.dbo.MA001040 u ON u.Id_Ubigeo=COALESCE(e.id_Ubigeo, c.Id_Ubigeo)
    WHERE p.emp_codigo='003' AND p.st_anulado='0' AND ${filtro}`;
  return `SELECT * FROM OPENQUERY(${ERP_LINKED_SERVER}, '${consulta.replaceAll("'", "''")}');`;
}

export function lugaresDelDia(fecha: string): string {
  if (!/^\d{8}$/.test(fecha)) throw new Error('Fecha inválida.');
  return lugares(`p.pvt_fecreg='${fecha}'`);
}

export function lugaresDePedidos(ids: number[]): string {
  if (!ids.length || ids.length > 100 || ids.some((id) => !Number.isInteger(id) || id < 1)) throw new Error('Pedidos inválidos.');
  return lugares(`p.id_pvt IN (${ids.join(',')})`);
}
